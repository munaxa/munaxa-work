import {
  success,
  type HandlerFailure,
  type Query,
  type QueryHandler,
  type Result,
  type Transaction,
} from '@work/kernel';

import type {
  BilingualName,
  ClaimKind,
  ClaimState,
  ClaimStateName,
} from '../domain/leave-claim.js';
import { stepAwaiting, type ApprovalStep, type Decision } from '../domain/leave-vocabulary.js';
import type { LeaveAttachmentDownload } from './attachment.use-case.js';
import { notFound } from './leave-context.js';
import { LeavePermissions } from './leave-permissions.js';
import { audienceOf, teamOf } from './self-service-queries.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * Reading claims, and the document on one (ADR-0087), each through its own door: the employee's
 * own, the direct manager's team, and HR's register. A claim the door does not reach is "not
 * found", which says nothing about other people's claims.
 */

export interface ClaimDecisionView {
  readonly step: ApprovalStep;
  readonly decision: Decision;
  readonly comment?: string;
  readonly decidedAt: string;
}

export interface ClaimView {
  readonly claimId: string;
  readonly employmentId: string;
  readonly claimTypeId: string;
  readonly kind: ClaimKind;
  readonly typeName?: BilingualName;
  readonly workDate: string;
  readonly startTime?: string;
  readonly endTime?: string;
  readonly minutes?: number;
  readonly amount?: string;
  readonly currency?: string;
  readonly project?: string;
  readonly note?: string;
  readonly state: ClaimStateName;
  readonly approvalSteps: readonly ApprovalStep[];
  readonly awaiting?: ApprovalStep;
  readonly hasDocument: boolean;
  /** Every file on the claim, names only (owner, 8 Dec 2026: several files). */
  readonly documents: readonly {
    readonly attachmentId: string;
    readonly fileName: string;
    readonly mediaType: string;
  }[];
  readonly requestedAt: string;
  readonly version: number;
  readonly decisions: readonly ClaimDecisionView[];
}

const clock = (minute: number): string =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

const timesOf = (claim: ClaimState) =>
  claim.startMinute === undefined || claim.endMinute === undefined
    ? {}
    : {
        startTime: clock(claim.startMinute),
        endTime: clock(claim.endMinute),
        minutes: claim.endMinute - claim.startMinute,
      };

const viewOf = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  claim: ClaimState,
  names: ReadonlyMap<string, BilingualName>,
): Promise<ClaimView> => {
  const stores = dependencies.stores;
  const decisions = await stores.claims.decisions(transaction, claim.id);
  const documents = await stores.attachments.allForClaim(transaction, claim.id);
  const awaiting =
    claim.state === 'pending_approval'
      ? stepAwaiting(claim.approvalSteps, decisions.length)
      : undefined;
  const typeName = names.get(claim.claimTypeId);

  return {
    claimId: claim.id,
    employmentId: claim.employmentId,
    claimTypeId: claim.claimTypeId,
    kind: claim.kind,
    ...(typeName === undefined ? {} : { typeName }),
    workDate: claim.workDate,
    ...timesOf(claim),
    ...(claim.amount === undefined ? {} : { amount: claim.amount }),
    ...(claim.currency === undefined ? {} : { currency: claim.currency }),
    ...(claim.project === undefined ? {} : { project: claim.project }),
    ...(claim.note === undefined ? {} : { note: claim.note }),
    state: claim.state,
    approvalSteps: claim.approvalSteps,
    ...(awaiting === undefined ? {} : { awaiting }),
    hasDocument: documents.length > 0,
    documents: documents.map((one) => ({
      attachmentId: one.id,
      fileName: one.fileName,
      mediaType: one.mediaType,
    })),
    requestedAt: claim.requestedAt.toISOString(),
    version: claim.version,
    decisions: decisions.map((one) => ({
      step: one.step,
      decision: one.decision,
      ...(one.comment === undefined ? {} : { comment: one.comment }),
      decidedAt: one.decidedAt.toISOString(),
    })),
  };
};

const LIMIT = 200;

const listed = (
  dependencies: LeaveDependencies,
  employmentIds: readonly string[] | undefined,
  state: ClaimStateName | undefined,
): Promise<readonly ClaimView[]> =>
  dependencies.unitOfWork.execute(async (transaction) => {
    const claims = await dependencies.stores.claims.list(transaction, {
      ...(employmentIds === undefined ? {} : { employmentIds }),
      ...(state === undefined ? {} : { state }),
      limit: LIMIT,
    });
    const types = await dependencies.stores.claims.types(transaction);
    const names = new Map(types.map((one) => [one.id, one.name]));

    return Promise.all(claims.map((claim) => viewOf(transaction, dependencies, claim, names)));
  });

interface ReadClaims<TName extends string> extends Query {
  readonly queryName: TName;
  readonly state?: ClaimStateName;
}

/** Whose claims this door reaches: a list of jobs, or `undefined` for the whole company. */
type Reach = (dependencies: LeaveDependencies) => Promise<readonly string[] | undefined>;

const ownReach: Reach = async (dependencies) => {
  const own = await audienceOf(dependencies).ownEmployment();

  return own === undefined ? [] : [own];
};

const teamReach: Reach = (dependencies) => teamOf(dependencies);

const registerReach: Reach = () => Promise.resolve(undefined);

const lister = <TName extends string>(
  dependencies: LeaveDependencies,
  queryName: TName,
  permission: string,
  reach: Reach,
): QueryHandler<ReadClaims<TName>, readonly ClaimView[]> => ({
  queryName,
  permission,
  handle: async (query) =>
    success(await listed(dependencies, await reach(dependencies), query.state)),
});

interface ReadClaimDocument<TName extends string> extends Query {
  readonly queryName: TName;
  readonly claimId: string;
  /** One file of several; absent, the latest one. */
  readonly attachmentId?: string;
}

const documentReader = <TName extends string>(
  dependencies: LeaveDependencies,
  queryName: TName,
  permission: string,
  reach: Reach,
): QueryHandler<ReadClaimDocument<TName>, LeaveAttachmentDownload> => ({
  queryName,
  permission,
  handle: async (query): Promise<Result<LeaveAttachmentDownload, HandlerFailure>> => {
    const jobs = await reach(dependencies);
    const found = await dependencies.unitOfWork.execute(async (transaction) => {
      const claim = await dependencies.stores.claims.byId(transaction, query.claimId);

      if (claim === undefined || (jobs !== undefined && !jobs.includes(claim.employmentId))) {
        return undefined;
      }

      const attachment =
        query.attachmentId === undefined
          ? await dependencies.stores.attachments.forClaim(transaction, claim.id)
          : (await dependencies.stores.attachments.allForClaim(transaction, claim.id)).find(
              (one) => one.id === query.attachmentId,
            );
      const content =
        attachment === undefined
          ? undefined
          : await dependencies.stores.attachments.content(transaction, attachment.id);

      return attachment === undefined || content === undefined
        ? undefined
        : { fileName: attachment.fileName, mediaType: attachment.mediaType, content };
    });

    return found === undefined ? notFound('claim document') : success(found);
  },
});

export type ReadOwnClaims = ReadClaims<'leave.my-claims'>;
export type ReadTeamClaims = ReadClaims<'leave.team-claims'>;
export type ReadClaimsRegister = ReadClaims<'leave.claims'>;
export type ReadOwnClaimDocument = ReadClaimDocument<'leave.my-claim-document'>;
export type ReadTeamClaimDocument = ReadClaimDocument<'leave.team-claim-document'>;
export type ReadClaimDocumentRegister = ReadClaimDocument<'leave.claim-document'>;

export const claimReadHandlers = (
  dependencies: LeaveDependencies,
): readonly QueryHandler<Query, unknown>[] =>
  [
    lister(dependencies, 'leave.my-claims', LeavePermissions.readOwn, ownReach),
    lister(dependencies, 'leave.team-claims', LeavePermissions.readTeam, teamReach),
    lister(dependencies, 'leave.claims', LeavePermissions.read, registerReach),
    documentReader(dependencies, 'leave.my-claim-document', LeavePermissions.readOwn, ownReach),
    documentReader(dependencies, 'leave.team-claim-document', LeavePermissions.readTeam, teamReach),
    documentReader(dependencies, 'leave.claim-document', LeavePermissions.read, registerReach),
  ] as readonly QueryHandler<Query, unknown>[];
