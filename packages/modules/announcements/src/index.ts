/**
 * Announcements (owner, 8 Dec 2026): HR writes a title and a message in English and Arabic for
 * everyone, some departments or some work sites, and sends it now or at a set time. Employees read
 * it in the app (Home card until opened, list, phone notification) and on their website.
 *
 * **What it does not do:** count readers. The owner chose no read count, so HR never sees who
 * opened an announcement; a reader's own mark only takes the dot off their own list (ADR-0097).
 */

export * from './contracts/index.js';

export { announcementsModule } from './application/announcements-module.js';
export { releaseDue as releaseDueAnnouncements } from './application/announcements-delivery.js';
export {
  ALL_ANNOUNCEMENTS_PERMISSIONS,
  AnnouncementsPermissions,
  type AnnouncementsPermission,
} from './application/announcements-permissions.js';
export type { AnnouncementsDependencies } from './application/announcements-dependencies.js';
export type {
  AnnouncementAudiencePort,
  AnnouncementPushPort,
  AnnouncementStore,
  Clock,
  Reader,
} from './application/announcements-ports.js';
export type {
  CreateAnnouncement,
  UpdateAnnouncement,
  WithdrawAnnouncement,
} from './application/announcement.use-case.js';
export type {
  AudienceSize,
  ListAnnouncements,
  MarkAnnouncementRead,
  ReadAnnouncement,
  ReadMyAnnouncements,
} from './application/announcements-queries.js';
export { inMemoryAnnouncementStore } from './application/in-memory-stores.js';
export { PostgresAnnouncementRepository } from './infrastructure/announcement.repository.js';
export { AnnouncementsDispatcher } from './api/announcements-dispatcher.js';
export { AnnouncementsController } from './api/announcements.controller.js';
export { MyAnnouncementsController } from './api/my-announcements.controller.js';
export {
  ANNOUNCEMENT_STATES,
  AUDIENCE_KINDS,
  inLanguage,
  MAX_AUDIENCE_IDS,
  MAX_BODY,
  MAX_TITLE,
} from './domain/announcement.js';
export type {
  AnnouncementRecord,
  AnnouncementState,
  Audience,
  AudienceKind,
  Bilingual,
} from './domain/announcement.js';
