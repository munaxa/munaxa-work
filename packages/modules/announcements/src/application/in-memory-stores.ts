import type { AnnouncementRecord } from '../domain/announcement.js';
import type { AnnouncementStore, Reader } from './announcements-ports.js';

const reaches = (announcement: AnnouncementRecord, reader: Reader): boolean => {
  const { kind, ids } = announcement.audience;
  if (kind === 'everyone') return true;
  const mine = kind === 'units' ? reader.unitIds : reader.siteIds;
  return ids.some((id) => mine.includes(id));
};

const sentAt = (announcement: AnnouncementRecord): number =>
  (announcement.publishAt ?? announcement.updatedAt).getTime();

/** Scheduled ones whose time has come, sent, stamped at their own time. */
const released = (
  rows: Map<string, AnnouncementRecord>,
  now: Date,
): readonly AnnouncementRecord[] => {
  const due = [...rows.values()].filter(
    (announcement) =>
      announcement.state === 'scheduled' &&
      announcement.publishAt !== undefined &&
      announcement.publishAt.getTime() <= now.getTime(),
  );
  const sent = due.map((announcement) => ({
    ...announcement,
    state: 'sent' as const,
    updatedAt: announcement.publishAt ?? now,
    version: announcement.version + 1,
  }));
  for (const announcement of sent) rows.set(announcement.announcementId, announcement);
  return sent;
};

/** Sent ones the reader is meant to see, newest first. */
const visible = (
  rows: Map<string, AnnouncementRecord>,
  reader: Reader,
  limit: number,
): readonly AnnouncementRecord[] =>
  [...rows.values()]
    .filter((announcement) => announcement.state === 'sent' && reaches(announcement, reader))
    .sort((left, right) => sentAt(right) - sentAt(left))
    .slice(0, limit);

/** The announcement tables in memory, for the behaviour suites. Same contract as the repository. */
export const inMemoryAnnouncementStore = (): AnnouncementStore & {
  readonly rows: Map<string, AnnouncementRecord>;
  readonly reads: Map<string, Date>;
} => {
  const rows = new Map<string, AnnouncementRecord>();
  /** `announcementId:membershipId` → when it was first opened. */
  const reads = new Map<string, Date>();
  const newestFirst = (): AnnouncementRecord[] =>
    [...rows.values()].sort(
      (left, right) =>
        right.createdAt.getTime() - left.createdAt.getTime() ||
        right.announcementId.localeCompare(left.announcementId),
    );

  return {
    rows,
    reads,
    insert: (_transaction, announcement) => {
      rows.set(announcement.announcementId, announcement);
      return Promise.resolve();
    },
    byId: (_transaction, id) => Promise.resolve(rows.get(id)),
    update: (_transaction, announcement, expectedVersion) => {
      const held = rows.get(announcement.announcementId);
      const open = held?.state === 'draft' || held?.state === 'scheduled';
      const withdrawing = announcement.state === 'withdrawn' && held?.state !== 'withdrawn';
      if (held?.version !== expectedVersion || !(open || withdrawing)) {
        return Promise.resolve(false);
      }
      rows.set(announcement.announcementId, { ...announcement, version: held.version + 1 });
      return Promise.resolve(true);
    },
    page: (_transaction, filter, page) => {
      const all = newestFirst().filter(
        (announcement) => filter.state === undefined || announcement.state === filter.state,
      );
      return Promise.resolve({
        items: all.slice(page.offset, page.offset + page.limit),
        total: all.length,
      });
    },
    releaseDue: (_transaction, now) => Promise.resolve(released(rows, now)),
    visibleTo: (_transaction, reader, limit) => Promise.resolve(visible(rows, reader, limit)),
    readBy: (_transaction, membershipId, ids) =>
      Promise.resolve(new Set(ids.filter((id) => reads.has(`${id}:${membershipId}`)))),
    markRead: (_transaction, id, membershipId, at) => {
      const key = `${id}:${membershipId}`;
      if (!reads.has(key)) reads.set(key, at);
      return Promise.resolve();
    },
  };
};
