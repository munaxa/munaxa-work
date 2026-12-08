import type { AnnouncementPageView, AnnouncementView } from '@work/announcements/contracts';

import { apiOutcome, type ApiOutcome } from '../shell/api-request';

/** What HR wrote, newest first (owner, 8 Dec 2026). No read count: the owner chose none. */
export const loadAnnouncements = (page: number): Promise<ApiOutcome<AnnouncementPageView>> =>
  apiOutcome<AnnouncementPageView>(`/announcements?page=${String(page)}&size=50`);

export const loadAnnouncement = (announcementId: string): Promise<ApiOutcome<AnnouncementView>> =>
  apiOutcome<AnnouncementView>(`/announcements/${encodeURIComponent(announcementId)}`);
