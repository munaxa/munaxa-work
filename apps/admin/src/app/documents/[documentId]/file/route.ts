import { apiSend } from '../../../../shell/api-write';
import { isRequestId } from '../../../../shell/api-file';

/**
 * "Open" on a document (owner, 20 Dec 2026). The Documents API decides who may open it, records
 * the attempt either way, and answers with a short-lived address of the file, which the browser is
 * sent to. Where it cannot, the person is told so in words.
 */
export const GET = async (
  _request: Request,
  { params }: { readonly params: Promise<{ readonly documentId: string }> },
): Promise<Response> => {
  const { documentId } = await params;
  if (!isRequestId(documentId)) return new Response('Not found', { status: 404 });
  const answer = await apiSend<{ readonly available?: boolean; readonly url?: string }>(
    'POST',
    `/documents/${documentId}/download`,
    {},
  );
  if (answer.kind !== 'ok') {
    return new Response('This document cannot be opened.', {
      status: answer.status >= 400 ? answer.status : 502,
    });
  }
  const url = answer.value?.url;
  return answer.value?.available === true && url !== undefined && url.startsWith('https://')
    ? Response.redirect(url, 302)
    : new Response('The file of this document is not available.', { status: 404 });
};

export const dynamic = 'force-dynamic';
