/**
 * An announcement HR writes for the company (owner, 8 Dec 2026): a title and a message in English
 * and Arabic, for everyone, some departments or some work sites, sent now or at a set time.
 *
 * Nothing here is about one employee. HR sees what it sent and when, never who read it (the owner
 * chose no read count); each reader's own "read" mark only takes the dot off their own list.
 */

export const AUDIENCE_KINDS = ['everyone', 'units', 'sites'] as const;
export type AudienceKind = (typeof AUDIENCE_KINDS)[number];

export const ANNOUNCEMENT_STATES = ['draft', 'scheduled', 'sent', 'withdrawn'] as const;
export type AnnouncementState = (typeof ANNOUNCEMENT_STATES)[number];

export const DELIVERIES = ['draft', 'now', 'later'] as const;
export type Delivery = (typeof DELIVERIES)[number];

export const MAX_TITLE = 120;
export const MAX_BODY = 4000;
export const MAX_AUDIENCE_IDS = 50;
/** The furthest ahead a send can be set. */
export const MAX_SCHEDULE_DAYS = 366;

export interface Bilingual {
  readonly en?: string;
  readonly ar?: string;
}

export interface Audience {
  readonly kind: AudienceKind;
  /** The organization units (with every unit under them) or work sites; empty for everyone. */
  readonly ids: readonly string[];
}

export interface AnnouncementRecord {
  readonly announcementId: string;
  readonly title: Bilingual;
  readonly body: Bilingual;
  readonly audience: Audience;
  readonly state: AnnouncementState;
  /** When it is shown and the phones are told: set for scheduled and sent ones. */
  readonly publishAt?: Date;
  readonly createdAt: Date;
  readonly createdBy: string;
  readonly updatedAt: Date;
  readonly version: number;
}

export interface Content {
  readonly title: Bilingual;
  readonly body: Bilingual;
  readonly audience: Audience;
}

export type Checked<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: string };

const ok = <T>(value: T): Checked<T> => ({ ok: true, value });
const no = <T>(reason: string): Checked<T> => ({ ok: false, reason });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Trimmed text in each language given; a blank language is left out. */
const cleaned = (text: Bilingual | undefined): Bilingual => {
  const en = typeof text?.en === 'string' ? text.en.trim() : '';
  const ar = typeof text?.ar === 'string' ? text.ar.trim() : '';
  return { ...(en === '' ? {} : { en }), ...(ar === '' ? {} : { ar }) };
};

const tooLong = (text: Bilingual, max: number): boolean =>
  (text.en?.length ?? 0) > max || (text.ar?.length ?? 0) > max;

const isEmpty = (text: Bilingual): boolean => text.en === undefined && text.ar === undefined;

const checkedAudience = (audience: Audience | undefined): Checked<Audience> => {
  const kind = audience?.kind;
  if (kind === undefined || !(AUDIENCE_KINDS as readonly string[]).includes(kind)) {
    return no('announcement_audience_invalid');
  }
  if (kind === 'everyone') return ok({ kind, ids: [] });
  const given: readonly unknown[] = Array.isArray(audience?.ids) ? audience.ids : [];
  if (given.length === 0) return no('announcement_audience_empty');
  const ids = given.filter((id): id is string => typeof id === 'string' && UUID.test(id));
  if (given.length > MAX_AUDIENCE_IDS || ids.length !== given.length) {
    return no('announcement_audience_invalid');
  }
  return ok({ kind, ids: [...new Set(ids.map((id) => id.toLowerCase()))] });
};

/**
 * What HR wrote, checked: a title and a message in at least one language (a reader whose language
 * is missing sees the other), within the lengths, and an audience that names something.
 */
export const checkedContent = (input: Partial<Content>): Checked<Content> => {
  const title = cleaned(input.title);
  const body = cleaned(input.body);
  if (isEmpty(title)) return no('announcement_title_missing');
  if (isEmpty(body)) return no('announcement_body_missing');
  if (tooLong(title, MAX_TITLE)) return no('announcement_title_too_long');
  if (tooLong(body, MAX_BODY)) return no('announcement_body_too_long');
  const audience = checkedAudience(input.audience);
  return audience.ok ? ok({ title, body, audience: audience.value }) : audience;
};

/**
 * Where a send leaves the announcement: a draft keeps nothing scheduled, "now" sends at once, and
 * "later" needs a time ahead (a minute's grace for the clock) and no more than a year away.
 */
export const plannedDelivery = (
  delivery: string,
  publishAt: string | undefined,
  now: Date,
): Checked<{ readonly state: AnnouncementState; readonly publishAt?: Date }> => {
  if (delivery === 'draft') return ok({ state: 'draft' });
  if (delivery === 'now') return ok({ state: 'sent', publishAt: now });
  if (delivery !== 'later') return no('announcement_delivery_invalid');
  const at = typeof publishAt === 'string' ? new Date(publishAt) : undefined;
  if (at === undefined || Number.isNaN(at.getTime())) return no('announcement_time_invalid');
  if (at.getTime() <= now.getTime() + 60_000) return no('announcement_time_past');
  if (at.getTime() > now.getTime() + MAX_SCHEDULE_DAYS * 86_400_000) {
    return no('announcement_time_too_far');
  }
  return ok({ state: 'scheduled', publishAt: at });
};

/** Only what has not gone out can be edited or sent again. */
export const isEditable = (state: AnnouncementState): boolean =>
  state === 'draft' || state === 'scheduled';

/** The text in the reader's language, or the other one when HR wrote only that. */
export const inLanguage = (text: Bilingual, language: string | undefined): string => {
  const arabic = language?.toLowerCase().startsWith('ar') === true;
  return (arabic ? (text.ar ?? text.en) : (text.en ?? text.ar)) ?? '';
};
