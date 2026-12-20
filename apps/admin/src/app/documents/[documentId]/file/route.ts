import { apiSend } from '../../../../shell/api-write';
import { isRequestId } from '../../../../shell/api-file';

/**
 * "Open" on a document (owner, 20 Dec 2026). The Documents API decides who may open it, records
 * the attempt either way, and answers with a short-lived address of the file, which the browser is
 * sent to. Where it cannot, the person is told so in words.
 */
/**
 * Opening a document is recorded, so only the person's own click on this site may do it: a link or
 * an image on another site must not make an HR browser write access events (security review
 * 20 Dec, L-1). Browsers send `Sec-Fetch-Site`; `none` is an address typed or bookmarked.
 */
const fromThisSite = (request: Request): boolean => {
  const site = request.headers.get('sec-fetch-site');
  return site === null || site === 'same-origin' || site === 'none';
};

export const GET = async (
  request: Request,
  { params }: { readonly params: Promise<{ readonly documentId: string }> },
): Promise<Response> => {
  const { documentId } = await params;
  if (!isRequestId(documentId)) return new Response('Not found', { status: 404 });
  if (!fromThisSite(request)) {
    return new Response('Open this document from the Documents page.', { status: 403 });
  }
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
