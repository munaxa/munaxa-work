/**
 * Announcements' permissions (owner, 8 Dec 2026).
 *
 * - `announcements.announcement.manage` — writing, scheduling, sending and withdrawing
 *   announcements, and listing what was sent. HR. No read count is ever shown (owner's choice).
 * - `announcements.announcement.read-own` — the announcements meant for the caller, and marking
 *   one read on their own list. Every employee.
 */
export const AnnouncementsPermissions = {
  manage: 'announcements.announcement.manage',
  readOwn: 'announcements.announcement.read-own',
} as const;

export type AnnouncementsPermission =
  (typeof AnnouncementsPermissions)[keyof typeof AnnouncementsPermissions];

export const ALL_ANNOUNCEMENTS_PERMISSIONS: readonly string[] =
  Object.values(AnnouncementsPermissions);
