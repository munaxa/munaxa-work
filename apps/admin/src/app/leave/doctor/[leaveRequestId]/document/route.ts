import { fileQuery, isRequestId, passFile } from '../../../../../shell/api-file';

/**
 * The document on a request waiting for the company doctor (ADR-0086). Only while it waits on the
 * doctor; the API decides, and answers 404 otherwise.
 */
export const GET = async (
  request: Request,
  { params }: { readonly params: Promise<{ readonly leaveRequestId: string }> },
): Promise<Response> => {
  const { leaveRequestId } = await params;
  return isRequestId(leaveRequestId)
    ? passFile(
        `/leave/approval-steps/company-doctor/requests/${leaveRequestId}/document${fileQuery(request)}`,
      )
    : new Response('Not found', { status: 404 });
};

export const dynamic = 'force-dynamic';
