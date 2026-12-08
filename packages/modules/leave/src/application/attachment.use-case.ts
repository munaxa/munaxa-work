import { createHash } from 'node:crypto';

import {
  success,
  uuidV7,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
  type Result,
  type HandlerFailure,
  type Transaction,
} from '@work/kernel';

import {
  ATTACHMENT_REFERENCE_PREFIX,
  ATTACHMENT_UNCLAIMED_HOURS,
  ATTACHMENT_UNCLAIMED_LIMIT,
  checkedAttachment,
  type AttachmentMediaType,
} from '../domain/leave-attachment.js';
import { accept, refuse, type LeaveResult } from '../domain/leave-rejection.js';
import { stepAwaiting } from '../domain/leave-vocabulary.js';
import { currentActor, currentTenant, notFound, refusedBy } from './leave-context.js';
import { LeavePermissions } from './leave-permissions.js';
import { audienceOf, directTeamOf } from './self-service-queries.js';
import type { LeaveRequestState } from '../domain/leave-request-state.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * Attaching a document to a leave request, and opening it again (ADR-0086).
 *
 * **Upload, then raise.** The file is stored first, unlinked, for one job and by one person; the
 * request raised next names it by id, and `claimAttachment` links it only for that same person and
 * job, once. An employee uploads for their own job only; HR, who raise leave on an employee's
 * behalf, upload for the job they name.
 *
 * **Who may open it**, each through their own door, and each door answers "not found" for anything
 * else so it says nothing about other people's leave:
 * - the employee, on their own request;
 * - HR, who read the register (`leave.read`);
 * - the direct manager, on their reports' requests (owner decision, 2 Dec 2026);
 * - the company doctor, while the request waits on the doctor's step.
 */

export interface UploadOwnLeaveAttachment extends Command {
  readonly commandName: 'leave.upload-own-attachment';
  readonly fileName: string;
  readonly mediaType: string;
  readonly content: Uint8Array;
}

export interface UploadLeaveAttachment extends Command {
  readonly commandName: 'leave.upload-attachment';
  readonly employmentId: string;
  readonly fileName: string;
  readonly mediaType: string;
  readonly content: Uint8Array;
}

export interface LeaveAttachmentUploaded {
  readonly attachmentId: string;
  readonly fileName: string;
  readonly mediaType: AttachmentMediaType;
  readonly sizeBytes: number;
}

export interface LeaveAttachmentDownload {
  readonly fileName: string;
  readonly mediaType: AttachmentMediaType;
  readonly content: Uint8Array;
}

const store = async (
  dependencies: LeaveDependencies,
  employmentId: string,
  upload: { readonly fileName: string; readonly mediaType: string; readonly content: Uint8Array },
): Promise<Result<LeaveAttachmentUploaded, HandlerFailure>> => {
  const file = checkedAttachment(upload.fileName, upload.mediaType, upload.content);

  if (!file.ok) return refusedBy<LeaveAttachmentUploaded>(file.error);

  const now = dependencies.clock.now();
  const id = uuidV7(now.getTime());
  const attachments = dependencies.stores.attachments;
  const stale = new Date(now.getTime() - ATTACHMENT_UNCLAIMED_HOURS * 3_600_000);

  // Files nobody claimed within a day go, and nobody keeps more than a few waiting (review M-2).
  const room = await dependencies.unitOfWork.execute(async (transaction) => {
    await attachments.removeUnclaimedBefore(transaction, stale);
    return (
      (await attachments.unclaimedBy(transaction, currentActor())) < ATTACHMENT_UNCLAIMED_LIMIT
    );
  });

  if (!room) {
    return refusedBy<LeaveAttachmentUploaded>({
      reason: 'attachment_limit_reached',
      messageKey: 'leave.rejection.attachment_limit_reached',
    });
  }

  await dependencies.unitOfWork.execute((transaction) =>
    attachments.insert(
      transaction,
      {
        id,
        tenantId: currentTenant(),
        employmentId,
        uploadedBy: currentActor(),
        fileName: file.value.fileName,
        mediaType: file.value.mediaType,
        sizeBytes: file.value.content.byteLength,
        sha256: createHash('sha256').update(file.value.content).digest('hex'),
        version: 0,
      },
      file.value.content,
    ),
  );

  return success({
    attachmentId: id,
    fileName: file.value.fileName,
    mediaType: file.value.mediaType,
    sizeBytes: file.value.content.byteLength,
  });
};

export const uploadOwnLeaveAttachmentHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<UploadOwnLeaveAttachment, LeaveAttachmentUploaded> => ({
  commandName: 'leave.upload-own-attachment',
  permission: LeavePermissions.requestOwn,

  handle: async (command) => {
    const own = await audienceOf(dependencies).ownEmployment();

    if (own === undefined) return notFound<LeaveAttachmentUploaded>('employment');
    return store(dependencies, own, command);
  },
});

export const uploadLeaveAttachmentHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<UploadLeaveAttachment, LeaveAttachmentUploaded> => ({
  commandName: 'leave.upload-attachment',
  permission: LeavePermissions.request,

  handle: (command) => store(dependencies, command.employmentId, command),
});

/**
 * Links an uploaded file to the request just raised, inside that request's transaction. Only the
 * person who uploaded it, for the same job, and only once; anything else is "not found".
 */
export const claimableAttachment = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  attachmentId: string,
  employmentId: string,
): Promise<LeaveResult<string>> => {
  const found = await dependencies.stores.attachments.unclaimed(transaction, attachmentId);

  if (
    found === undefined ||
    found.uploadedBy !== currentActor() ||
    found.employmentId !== employmentId
  ) {
    return refuse('attachment_not_found');
  }
  return accept(`${ATTACHMENT_REFERENCE_PREFIX}${found.id}`);
};

export const claimAttachment = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  attachmentIds: string | readonly string[] | undefined,
  leaveRequestId: string,
): Promise<void> => {
  const ids =
    attachmentIds === undefined
      ? []
      : typeof attachmentIds === 'string'
        ? [attachmentIds]
        : attachmentIds;

  for (const attachmentId of ids) {
    // Checked above in the same transaction; losing a race here rolls the whole request back.
    if (!(await dependencies.stores.attachments.claim(transaction, attachmentId, leaveRequestId))) {
      throw new Error('The attachment was claimed by another request at the same moment.');
    }
  }
};

/** Every upload named must be the caller's own, for this job, and not yet claimed. */
export const claimableAttachments = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  attachmentIds: readonly string[],
  employmentId: string,
): Promise<LeaveResult<string | undefined>> => {
  let first: string | undefined;

  for (const attachmentId of attachmentIds) {
    const usable = await claimableAttachment(transaction, dependencies, attachmentId, employmentId);

    if (!usable.ok) return usable;
    first ??= usable.value;
  }
  return accept(first);
};

export const tooManyAttachments = <TValue>(): LeaveResult<TValue> =>
  refuse<TValue>('too_many_attachments');

type Door = (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  request: LeaveRequestState,
) => Promise<boolean>;

/**
 * The document of a request, or of the request it amends: an amendment carries its original's
 * document forward, and the file stays linked where it was uploaded.
 */
const documentOfChain = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  request: LeaveRequestState,
  attachmentId?: string,
) => {
  let current: LeaveRequestState | undefined = request;

  for (let depth = 0; current !== undefined && depth < MAX_AMENDMENTS; depth += 1) {
    const found =
      attachmentId === undefined
        ? await dependencies.stores.attachments.forRequest(transaction, current.id)
        : (await dependencies.stores.attachments.allForRequest(transaction, current.id)).find(
            (one) => one.id === attachmentId,
          );

    if (found !== undefined) return found;
    if (current.supersedesRequestId === undefined) return undefined;
    current = await dependencies.stores.requests.byId(transaction, current.supersedesRequestId);
  }
  return undefined;
};

/** Every file of the request, or of the earliest request it amends that has any. */
const documentsOfChain = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  request: LeaveRequestState,
) => {
  let current: LeaveRequestState | undefined = request;

  for (let depth = 0; current !== undefined && depth < MAX_AMENDMENTS; depth += 1) {
    const found = await dependencies.stores.attachments.allForRequest(transaction, current.id);

    if (found.length > 0) return found;
    if (current.supersedesRequestId === undefined) return [];
    current = await dependencies.stores.requests.byId(transaction, current.supersedesRequestId);
  }
  return [];
};

const MAX_AMENDMENTS = 10;

/** The file of a request, when `door` lets this caller open it. */
const openThrough = async (
  dependencies: LeaveDependencies,
  leaveRequestId: string,
  door: Door,
  attachmentId?: string,
): Promise<Result<LeaveAttachmentDownload, HandlerFailure>> => {
  const found = await dependencies.unitOfWork.execute(async (transaction) => {
    const request = await dependencies.stores.requests.byId(transaction, leaveRequestId);

    if (request === undefined || !(await door(transaction, dependencies, request))) {
      return undefined;
    }

    const attachment = await documentOfChain(transaction, dependencies, request, attachmentId);

    if (attachment === undefined) return undefined;

    const content = await dependencies.stores.attachments.content(transaction, attachment.id);

    return content === undefined
      ? undefined
      : { fileName: attachment.fileName, mediaType: attachment.mediaType, content };
  });

  return found === undefined ? notFound('leave document') : success(found);
};

const ownDoor: Door = async (_transaction, dependencies, request) => {
  const own = await audienceOf(dependencies).ownEmployment();

  return own !== undefined && own === request.employmentId;
};

const registerDoor: Door = () => Promise.resolve(true);

const teamDoor: Door = async (_transaction, dependencies, request) =>
  (await directTeamOf(dependencies)).includes(request.employmentId);

const doctorDoor: Door = async (transaction, dependencies, request) => {
  if (!request.approvalSteps.includes('company_doctor')) return false;
  if (await ownDoor(transaction, dependencies, request)) return false;

  const decided = await dependencies.stores.decisions.forRequest(transaction, request.id);

  return (
    request.state === 'pending_approval' &&
    stepAwaiting(request.approvalSteps, decided.length) === 'company_doctor'
  );
};

interface ReadAttachment<TName extends string> extends Query {
  readonly queryName: TName;
  readonly leaveRequestId: string;
  /** One file of several; absent, the latest one (the older single-document behaviour). */
  readonly attachmentId?: string;
}

/** One file of a request, as a list shows it: never its content. */
export interface LeaveDocumentSummary {
  readonly attachmentId: string;
  readonly fileName: string;
  readonly mediaType: AttachmentMediaType;
}

interface ListAttachments<TName extends string> extends Query {
  readonly queryName: TName;
  readonly leaveRequestId: string;
}

/** The files of a request, through the same door as the download, so the same people see them. */
const listThrough = async (
  dependencies: LeaveDependencies,
  leaveRequestId: string,
  door: Door,
): Promise<Result<readonly LeaveDocumentSummary[], HandlerFailure>> => {
  const found = await dependencies.unitOfWork.execute(async (transaction) => {
    const request = await dependencies.stores.requests.byId(transaction, leaveRequestId);

    if (request === undefined || !(await door(transaction, dependencies, request))) {
      return undefined;
    }
    return (await documentsOfChain(transaction, dependencies, request)).map((one) => ({
      attachmentId: one.id,
      fileName: one.fileName,
      mediaType: one.mediaType,
    }));
  });

  return found === undefined ? notFound('leave request') : success(found);
};

const lister = <TName extends string>(
  dependencies: LeaveDependencies,
  queryName: TName,
  permission: string,
  door: Door,
): QueryHandler<ListAttachments<TName>, readonly LeaveDocumentSummary[]> => ({
  queryName,
  permission,
  handle: (query) => listThrough(dependencies, query.leaveRequestId, door),
});

export type ListOwnLeaveAttachments = ListAttachments<'leave.my-request-documents'>;
export type ListLeaveAttachments = ListAttachments<'leave.request-documents'>;
export type ListTeamLeaveAttachments = ListAttachments<'leave.team-request-documents'>;
export type ListMedicalLeaveAttachments = ListAttachments<'leave.medical-request-documents'>;

export const attachmentListHandlers = (
  dependencies: LeaveDependencies,
): readonly QueryHandler<ListAttachments<string>, readonly LeaveDocumentSummary[]>[] => [
  lister(dependencies, 'leave.my-request-documents', LeavePermissions.readOwn, ownDoor),
  lister(dependencies, 'leave.request-documents', LeavePermissions.read, registerDoor),
  lister(dependencies, 'leave.team-request-documents', LeavePermissions.readTeam, teamDoor),
  lister(
    dependencies,
    'leave.medical-request-documents',
    LeavePermissions.approveMedical,
    doctorDoor,
  ),
];

const reader = <TName extends string>(
  dependencies: LeaveDependencies,
  queryName: TName,
  permission: string,
  door: Door,
): QueryHandler<ReadAttachment<TName>, LeaveAttachmentDownload> => ({
  queryName,
  permission,
  handle: (query) => openThrough(dependencies, query.leaveRequestId, door, query.attachmentId),
});

export type ReadOwnLeaveAttachment = ReadAttachment<'leave.my-request-document'>;
export type ReadLeaveAttachment = ReadAttachment<'leave.request-document'>;
export type ReadTeamLeaveAttachment = ReadAttachment<'leave.team-request-document'>;
export type ReadMedicalLeaveAttachment = ReadAttachment<'leave.medical-request-document'>;

export const attachmentReadHandlers = (
  dependencies: LeaveDependencies,
): readonly QueryHandler<ReadAttachment<string>, LeaveAttachmentDownload>[] => [
  reader(dependencies, 'leave.my-request-document', LeavePermissions.readOwn, ownDoor),
  reader(dependencies, 'leave.request-document', LeavePermissions.read, registerDoor),
  reader(dependencies, 'leave.team-request-document', LeavePermissions.readTeam, teamDoor),
  reader(
    dependencies,
    'leave.medical-request-document',
    LeavePermissions.approveMedical,
    doctorDoor,
  ),
];
