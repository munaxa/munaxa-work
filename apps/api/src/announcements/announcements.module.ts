import { Module } from '@nestjs/common';
import {
  AnnouncementsController,
  AnnouncementsDispatcher,
  MyAnnouncementsController,
} from '@work/announcements';
import { Dispatcher } from '@work/kernel';

import { DISPATCHER } from '../identity/identity.tokens.js';
import { IdentityModule } from '../identity/identity.module.js';
import { DatabaseModule } from '../persistence/database.module.js';
import { AnnouncementSchedule } from './announcements-schedule.js';

/**
 * Announcements' transport, dispatching through the pipeline the identity module assembled, and
 * the once-a-minute check that sends planned ones on time.
 */
@Module({
  imports: [IdentityModule, DatabaseModule],
  controllers: [MyAnnouncementsController, AnnouncementsController],
  providers: [
    {
      provide: AnnouncementsDispatcher,
      inject: [DISPATCHER],
      useFactory: (dispatcher: Dispatcher): AnnouncementsDispatcher =>
        new AnnouncementsDispatcher(dispatcher),
    },
    AnnouncementSchedule,
  ],
})
export class AnnouncementsModule {}
