import { fileQuery, isRequestId, passFile } from '../../../../../shell/api-file';

/**
 * The document on an overtime or reimbursement claim, for HR (ADR-0087). The API decides who may
 * open it, and answers 404 otherwise.
 */
export const GET = async (
  request: Request,
  { params }: { readonly params: Promise<{ readonly claimId: string }> },
): Promise<Response> => {
  const { claimId } = await params;
  return isRequestId(claimId)
    ? passFile(`/leave/claims/${claimId}/document${fileQuery(request)}`)
    : new Response('Not found', { status: 404 });
};

export const dynamic = 'force-dynamic';
