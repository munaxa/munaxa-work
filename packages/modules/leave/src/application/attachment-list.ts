import {
  success,
  type HandlerFailure,
  type Query,
  type QueryHandler,
  type Result,
  type Transaction,
} from '@work/kernel';

import type { AttachmentMediaType } from '../domain/leave-attachment.js';
import type { LeaveRequestState } from '../domain/leave-request-state.js';
import {
  doctorDoor,
  MAX_AMENDMENTS,
  ownDoor,
  registerDoor,
  teamDoor,
  type Door,
} from './attachment.use-case.js';
import { notFound } from './leave-context.js';
import type { LeaveDependencies } from './leave-dependencies.js';
import { LeavePermissions } from './leave-permissions.js';

/**
 * The files of a leave request, names only (owner, 8 Dec 2026: several files per request), through
 * the same doors as the download: the employee, HR, the direct manager and the company doctor on
 * their step see the list; nobody else learns the request has files.
 */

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
