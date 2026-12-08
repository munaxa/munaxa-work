import type { Command, CommandHandler, Query, QueryHandler, WorkModule } from '@work/kernel';

import {
  createAnnouncementHandler,
  updateAnnouncementHandler,
  withdrawAnnouncementHandler,
} from './announcement.use-case.js';
import {
  audienceSizeHandler,
  listAnnouncementsHandler,
  markAnnouncementReadHandler,
  myAnnouncementsHandler,
  readAnnouncementHandler,
} from './announcements-queries.js';
import {
  ALL_ANNOUNCEMENTS_PERMISSIONS,
  AnnouncementsPermissions,
} from './announcements-permissions.js';
import type { AnnouncementsDependencies } from './announcements-dependencies.js';

/** Announcements (owner, 8 Dec 2026): HR writes, everyone it is meant for reads. */
export const announcementsModule = (dependencies: AnnouncementsDependencies): WorkModule => ({
  name: 'announcements',

  commands: [
    createAnnouncementHandler(dependencies),
    updateAnnouncementHandler(dependencies),
    withdrawAnnouncementHandler(dependencies),
    markAnnouncementReadHandler(dependencies),
  ] as readonly CommandHandler<Command, unknown>[],

  queries: [
    listAnnouncementsHandler(dependencies),
    readAnnouncementHandler(dependencies),
    audienceSizeHandler(dependencies),
    myAnnouncementsHandler(dependencies),
  ] as readonly QueryHandler<Query, unknown>[],

  navigation: [
    {
      key: 'announcements.announcements',
      path: '/announcements',
      permission: AnnouncementsPermissions.manage,
      order: 67,
    },
  ],

  permissions: ALL_ANNOUNCEMENTS_PERMISSIONS,
});
