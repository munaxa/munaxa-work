import type { AnnouncementRecord } from '../domain/announcement.js';
import type { AnnouncementView, MyAnnouncementView } from '../contracts/views.js';

/** An announcement as HR's screens show it. No read count: the owner chose none. */
export const announcementView = (announcement: AnnouncementRecord): AnnouncementView => ({
  announcementId: announcement.announcementId,
  title: announcement.title,
  body: announcement.body,
  audience: { kind: announcement.audience.kind, ids: [...announcement.audience.ids] },
  state: announcement.state,
  ...(announcement.publishAt === undefined
    ? {}
    : { publishAt: announcement.publishAt.toISOString() }),
  createdAt: announcement.createdAt.toISOString(),
  updatedAt: announcement.updatedAt.toISOString(),
  version: announcement.version,
});

/** An announcement as its reader sees it: what it says, when, and whether they opened it. */
export const myAnnouncementView = (
  announcement: AnnouncementRecord,
  read: boolean,
): MyAnnouncementView => ({
  announcementId: announcement.announcementId,
  title: announcement.title,
  body: announcement.body,
  sentAt: (announcement.publishAt ?? announcement.updatedAt).toISOString(),
  read,
});
