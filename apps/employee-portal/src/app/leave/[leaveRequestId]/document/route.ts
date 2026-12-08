import { apiFile } from '../../../../shell/api';
import { fileQuery } from '../../../../shell/file-links';

const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The document on one of the reader's own leave requests (ADR-0086). The API decides; 404 else. */
export const GET = async (
  request: Request,
  { params }: { readonly params: Promise<{ readonly leaveRequestId: string }> },
): Promise<Response> => {
  const { leaveRequestId } = await params;
  return REQUEST_ID.test(leaveRequestId)
    ? apiFile(`/me/leave/requests/${leaveRequestId}/document${fileQuery(request)}`)
    : new Response('Not found', { status: 404 });
};

export const dynamic = 'force-dynamic';
