import { whenText } from './announcement-table';

/** The views of Company > Announcements (owner, 13 Dec 2026) and what the page counts. */

export const VIEWS = ['sent', 'planned', 'drafts', 'withdrawn'] as const;
export type AnnouncementsView = (typeof VIEWS)[number];

/** The API's state for each view. */
export const STATE_OF: Readonly<Record<AnnouncementsView, string>> = {
  sent: 'sent',
  planned: 'scheduled',
  drafts: 'draft',
  withdrawn: 'withdrawn',
};

export const viewOf = (asked: string | undefined): AnnouncementsView =>
  VIEWS.find((one) => one === asked) ?? 'sent';

export interface AnnouncementCounts {
  readonly sent: number | undefined;
  readonly planned: number | undefined;
  readonly drafts: number | undefined;
  readonly withdrawn: number | undefined;
  /** Sent since the first of this month, from the newest sent announcements. */
  readonly sentThisMonth: number | undefined;
  /** When the next planned one goes out. */
  readonly next: string | undefined;
}

export const whenOf = (iso: string | undefined, language: 'en' | 'ar'): string | undefined =>
  iso === undefined ? undefined : whenText(iso, language);
