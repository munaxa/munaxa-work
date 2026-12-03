import { isRequestId, passFile } from '../../../../shell/api-file';

/**
 * A person's profile picture (3 Dec 2026), for the screens that show it. People decides who may
 * see it and answers 404 otherwise; the bytes pass through as an image that is never cached or
 * sniffed.
 */
export const GET = async (
  _request: Request,
  { params }: { readonly params: Promise<{ readonly personId: string }> },
): Promise<Response> => {
  const { personId } = await params;
  return isRequestId(personId)
    ? passFile(`/people/${personId}/photo/file`)
    : new Response('Not found', { status: 404 });
};

export const dynamic = 'force-dynamic';
