import { apiUpload, type ApiOutcome } from './api';

/** The largest file, its kinds, and how many on one request or claim (owner, 8 Dec 2026). */
const MAX_DOCUMENT = 5 * 1024 * 1024;
const DOCUMENT_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
export const MAX_DOCUMENTS = 5;

const reasonOf = (outcome: Exclude<ApiOutcome<unknown>, { readonly kind: 'ok' }>): string =>
  outcome.kind === 'rejected' ? outcome.reason : `portal.failure.${outcome.kind}`;

/**
 * Every file chosen on the form (`document`, several allowed), checked, then uploaded one by one:
 * the request or claim names the ids that came back. `fail` ends the action with a reason.
 */
export const uploadedAll = async (
  form: FormData,
  fail: (reason: string) => never,
): Promise<readonly string[]> => {
  const files = form
    .getAll('document')
    .filter((file): file is File => file instanceof File && file.size > 0);

  if (files.length > MAX_DOCUMENTS) fail('leave.rejection.too_many_attachments');
  for (const file of files) {
    if (file.size > MAX_DOCUMENT) fail('leave.rejection.attachment_too_large');
    if (!DOCUMENT_TYPES.has(file.type)) fail('leave.rejection.attachment_type_not_allowed');
  }

  const ids: string[] = [];

  for (const file of files) {
    const stored = await apiUpload<{ readonly attachmentId: string }>('/me/leave/documents', file);

    if (stored.kind !== 'ok') fail(reasonOf(stored));
    ids.push(stored.value.attachmentId);
  }
  return ids;
};
