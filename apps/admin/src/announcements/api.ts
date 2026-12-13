import type { AnnouncementPageView, AnnouncementView } from '@work/announcements/contracts';

import { companyToday } from '../reports/dates';
import { apiOutcome, type ApiOutcome } from '../shell/api-request';
import { STATE_OF, whenOf, type AnnouncementCounts, type AnnouncementsView } from './counts';

/** What HR wrote, newest first (owner, 8 Dec 2026). No read count: the owner chose none. */
export const loadAnnouncements = (
  page: number,
  view?: AnnouncementsView,
): Promise<ApiOutcome<AnnouncementPageView>> =>
  apiOutcome<AnnouncementPageView>(
    `/announcements?page=${String(page)}&size=50${view === undefined ? '' : `&state=${STATE_OF[view]}`}`,
  );

export const loadAnnouncement = (announcementId: string): Promise<ApiOutcome<AnnouncementView>> =>
  apiOutcome<AnnouncementView>(`/announcements/${encodeURIComponent(announcementId)}`);

const totalOf = (outcome: ApiOutcome<AnnouncementPageView>): number | undefined =>
  outcome.kind === 'ok' ? outcome.value.total : undefined;

const itemsOf = (outcome: ApiOutcome<AnnouncementPageView>): readonly AnnouncementView[] =>
  outcome.kind === 'ok' ? outcome.value.items : [];

/** The figures on the Announcements page: one small read per state. */
export const loadCounts = async (language: 'en' | 'ar'): Promise<AnnouncementCounts> => {
  const [sent, planned, drafts, withdrawn] = await Promise.all([
    loadAnnouncements(0, 'sent'),
    loadAnnouncements(0, 'planned'),
    loadAnnouncements(0, 'drafts'),
    loadAnnouncements(0, 'withdrawn'),
  ]);
  const month = companyToday().slice(0, 7);
  const next = itemsOf(planned)
    .map((one) => one.publishAt)
    .filter((at): at is string => at !== undefined)
    .sort()[0];
  return {
    sent: totalOf(sent),
    planned: totalOf(planned),
    drafts: totalOf(drafts),
    withdrawn: totalOf(withdrawn),
    sentThisMonth:
      sent.kind === 'ok'
        ? itemsOf(sent).filter((one) =>
            companyToday(new Date(one.publishAt ?? 0)).startsWith(month),
          ).length
        : undefined,
    next: whenOf(next, language),
  };
};
