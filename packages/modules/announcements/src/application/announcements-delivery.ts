import type { AnnouncementsDependencies } from './announcements-dependencies.js';

/**
 * Planned announcements whose time has come go out: they become sent and the phones are told,
 * each exactly once (the release is one conditional update; only the caller that changed the row
 * tells anybody).
 *
 * Two callers run it. The API's once-a-minute check runs it for each company with one due (owner,
 * 8 Dec 2026), so the phones hear at the planned minute. Every read of announcements also runs it
 * first, so nobody ever sees a list without an announcement whose time has passed, even in the
 * minute before the check (ADR-0097).
 */
export const releaseDue = async (dependencies: AnnouncementsDependencies): Promise<void> => {
  const released = await dependencies.unitOfWork.execute((transaction) =>
    dependencies.announcements.releaseDue(transaction, dependencies.clock.now()),
  );
  for (const announcement of released) void dependencies.push.announce(announcement);
};
