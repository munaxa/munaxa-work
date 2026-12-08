import { fileQuery, isRequestId, passFile } from '../../../../../shell/api-file';

/** The document on a leave request, for HR (ADR-0086). The API decides; 404 otherwise. */
export const GET = async (
  request: Request,
  { params }: { readonly params: Promise<{ readonly leaveRequestId: string }> },
): Promise<Response> => {
  const { leaveRequestId } = await params;
  return isRequestId(leaveRequestId)
    ? passFile(`/leave/requests/${leaveRequestId}/document${fileQuery(request)}`)
    : new Response('Not found', { status: 404 });
};

export const dynamic = 'force-dynamic';
