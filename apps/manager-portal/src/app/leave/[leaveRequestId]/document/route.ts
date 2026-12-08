import { apiFile } from '../../../../shell/api';
import { fileQuery } from '../../../../shell/file-links';

const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The document on a team member's leave request (ADR-0086). Only for the reader's own team and
 * not where a company doctor checks it; the API decides and answers 404 otherwise.
 */
export const GET = async (
  request: Request,
  { params }: { readonly params: Promise<{ readonly leaveRequestId: string }> },
): Promise<Response> => {
  const { leaveRequestId } = await params;
  return REQUEST_ID.test(leaveRequestId)
    ? apiFile(`/my-team/leave/requests/${leaveRequestId}/document${fileQuery(request)}`)
    : new Response('Not found', { status: 404 });
};

export const dynamic = 'force-dynamic';
