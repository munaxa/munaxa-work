import type { AnnouncementsDependencies } from './announcements-dependencies.js';

/**
 * Scheduled announcements whose time has come go out: they become sent and the phones are told,
 * each exactly once (the release is one conditional update; only the caller that changed the row
 * tells anybody).
 *
 * There is no background scheduler in Munaxa Work, so this runs whenever somebody in the company
 * reads announcements: every employee's app and website, and HR's list. The announcement is shown
 * from its time either way, because readers only see sent ones and the release happens before
 * the read; the phone notification follows the first read after the time (ADR-0097).
 */
export const releaseDue = async (dependencies: AnnouncementsDependencies): Promise<void> => {
  const released = await dependencies.unitOfWork.execute((transaction) =>
    dependencies.announcements.releaseDue(transaction, dependencies.clock.now()),
  );
  for (const announcement of released) void dependencies.push.announce(announcement);
};
