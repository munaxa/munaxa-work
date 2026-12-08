'use server';

import { apiSend } from '../shell/api-write';
import { backOf, many, optionalNumber, optionalText, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * HR's announcement form (owner, 8 Dec 2026). One form, two buttons: "Save as draft" sends
 * `intent=draft`, "Send" sends `intent=send` with `when=now` or `when=later` and the time the
 * browser turned into ISO 8601 with the reader's own offset.
 */

const KINDS = new Set(['everyone', 'units', 'sites']);

const writtenFrom = (form: FormData) => {
  const kind = KINDS.has(text(form, 'audience')) ? text(form, 'audience') : 'everyone';
  const later = text(form, 'when') === 'later';
  const delivery = text(form, 'intent') === 'draft' ? 'draft' : later ? 'later' : 'now';
  const publishAt = optionalText(form, 'publishAt');
  return {
    title: { en: text(form, 'title.en'), ar: text(form, 'title.ar') },
    body: { en: text(form, 'body.en'), ar: text(form, 'body.ar') },
    audience: { kind, ids: kind === 'everyone' ? [] : many(form, `${kind}Id`) },
    delivery,
    ...(delivery === 'later' && publishAt !== undefined ? { publishAt } : {}),
  };
};

const resultKey = (delivery: string): string =>
  delivery === 'draft'
    ? 'admin.result.announcementSaved'
    : delivery === 'later'
      ? 'admin.result.announcementScheduled'
      : 'admin.result.announcementSent';

/** A new announcement, or a change to one that has not gone out. */
export const saveAnnouncement = async (form: FormData): Promise<void> => {
  const language = optionalText(form, 'lang') ?? 'en';
  const announcementId = optionalText(form, 'announcementId');
  const written = writtenFrom(form);
  const outcome =
    announcementId === undefined
      ? await apiSend('POST', '/announcements', written)
      : await apiSend('PUT', `/announcements/${encodeURIComponent(announcementId)}`, {
          ...written,
          expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
        });
  return finish(
    outcome,
    backOf(form),
    resultKey(written.delivery),
    `/announcements?lang=${language}`,
  );
};

/** Takes an announcement off everybody's list. */
export const withdrawAnnouncement = async (form: FormData): Promise<void> => {
  const language = optionalText(form, 'lang') ?? 'en';
  return finish(
    await apiSend(
      'POST',
      `/announcements/${encodeURIComponent(text(form, 'announcementId'))}/withdraw`,
      { expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0 },
    ),
    backOf(form),
    'admin.result.announcementWithdrawn',
    `/announcements?lang=${language}`,
  );
};

/** How many people an audience reaches today, for the form's "Send to 23 people". */
export const countAudience = async (
  kind: string,
  ids: readonly string[],
): Promise<number | undefined> => {
  if (!KINDS.has(kind) || ids.length > 50) return undefined;
  if (kind !== 'everyone' && ids.length === 0) return 0;
  const outcome = await apiSend<{ readonly people?: number }>(
    'POST',
    '/announcements/audience-size',
    { audience: { kind, ids: kind === 'everyone' ? [] : [...ids] } },
  );
  return outcome.kind === 'ok' ? outcome.value?.people : undefined;
};
