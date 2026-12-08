import { apiFile } from '../../../../shell/api';
import { fileQuery } from '../../../../shell/file-links';

const CLAIM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The document on one of the reader's own claims (ADR-0087). The API decides; 404 otherwise. */
export const GET = async (
  request: Request,
  { params }: { readonly params: Promise<{ readonly claimId: string }> },
): Promise<Response> => {
  const { claimId } = await params;
  return CLAIM_ID.test(claimId)
    ? apiFile(`/me/leave/claims/${claimId}/document${fileQuery(request)}`)
    : new Response('Not found', { status: 404 });
};

export const dynamic = 'force-dynamic';
