import type { UnitOfWork } from '@work/kernel';

import type {
  AnnouncementAudiencePort,
  AnnouncementPushPort,
  AnnouncementStore,
  Clock,
} from './announcements-ports.js';

export interface AnnouncementsDependencies {
  readonly unitOfWork: UnitOfWork;
  readonly announcements: AnnouncementStore;
  readonly audience: AnnouncementAudiencePort;
  readonly push: AnnouncementPushPort;
  readonly clock: Clock;
}
