import {
  err,
  success,
  type Command,
  type CommandHandler,
  type HandlerFailure,
  type Query,
  type QueryHandler,
  type Result,
} from '@work/kernel';

import { checkedContent, type AnnouncementState, type Audience } from '../domain/announcement.js';
import { notFound, refusedBy, UUID } from './announcements-context.js';
import { releaseDue } from './announcements-delivery.js';
import { AnnouncementsPermissions } from './announcements-permissions.js';
import { announcementView, myAnnouncementView } from './announcements-views.js';
import type { AnnouncementsDependencies } from './announcements-dependencies.js';
import type {
  AnnouncementPageView,
  AnnouncementView,
  MyAnnouncementView,
} from '../contracts/views.js';

/** Reading announcements: HR's list and one to edit, how many an audience reaches, and my own. */

const DEFAULT_SIZE = 50;
const MAX_SIZE = 100;
/** The most a reader's list shows: the newest. */
const MY_LIMIT = 50;
const STATES: readonly string[] = ['draft', 'scheduled', 'sent', 'withdrawn'];

export interface ListAnnouncements extends Query {
  readonly queryName: 'announcements.list';
  readonly state?: string;
  readonly page?: number;
  readonly size?: number;
}

export interface ReadAnnouncement extends Query {
  readonly queryName: 'announcements.read';
  readonly announcementId: string;
}

export interface AudienceSize extends Query {
  readonly queryName: 'announcements.audience-size';
  readonly audience: Audience;
}

export interface ReadMyAnnouncements extends Query {
  readonly queryName: 'announcements.mine';
}

export interface MarkAnnouncementRead extends Command {
  readonly commandName: 'announcements.mark-read';
  readonly announcementId: string;
}

const invalid = <T>(field: string, message: string): Result<T, HandlerFailure> =>
  err({ kind: 'validation', failures: [{ field, message }] });

export const listAnnouncementsHandler = (
  dependencies: AnnouncementsDependencies,
): QueryHandler<ListAnnouncements, AnnouncementPageView> => ({
  queryName: 'announcements.list',
  permission: AnnouncementsPermissions.manage,

  handle: async (query) => {
    await releaseDue(dependencies);
    const size = Math.min(
      Math.max(Number(query.size ?? DEFAULT_SIZE) || DEFAULT_SIZE, 1),
      MAX_SIZE,
    );
    const page = Math.max(Number(query.page ?? 0) || 0, 0);
    const state = STATES.includes(String(query.state))
      ? { state: query.state as AnnouncementState }
      : {};
    const found = await dependencies.unitOfWork.execute((transaction) =>
      dependencies.announcements.page(transaction, state, { limit: size, offset: page * size }),
    );
    return success({ items: found.items.map(announcementView), total: found.total });
  },
});

export const readAnnouncementHandler = (
  dependencies: AnnouncementsDependencies,
): QueryHandler<ReadAnnouncement, AnnouncementView> => ({
  queryName: 'announcements.read',
  permission: AnnouncementsPermissions.manage,

  handle: async (query) => {
    if (!UUID.test(String(query.announcementId))) return notFound();
    const found = await dependencies.unitOfWork.execute((transaction) =>
      dependencies.announcements.byId(transaction, query.announcementId),
    );
    return found === undefined ? notFound() : success(announcementView(found));
  },
});

export const audienceSizeHandler = (
  dependencies: AnnouncementsDependencies,
): QueryHandler<AudienceSize, { readonly people?: number }> => ({
  queryName: 'announcements.audience-size',
  permission: AnnouncementsPermissions.manage,

  handle: async (query) => {
    const checked = checkedContent({
      title: { en: '-' },
      body: { en: '-' },
      audience: query.audience,
    });
    if (!checked.ok) return invalid('audience', 'everyone, or up to 50 units or sites');
    const people = await dependencies.audience.size(checked.value.audience);
    return success(people === undefined ? {} : { people });
  },
});

export const myAnnouncementsHandler = (
  dependencies: AnnouncementsDependencies,
): QueryHandler<ReadMyAnnouncements, { readonly items: readonly MyAnnouncementView[] }> => ({
  queryName: 'announcements.mine',
  permission: AnnouncementsPermissions.readOwn,

  handle: async () => {
    await releaseDue(dependencies);
    const reader = await dependencies.audience.reader();
    if (reader === undefined) return success({ items: [] });
    const items = await dependencies.unitOfWork.execute(async (transaction) => {
      const visible = await dependencies.announcements.visibleTo(transaction, reader, MY_LIMIT);
      const read = await dependencies.announcements.readBy(
        transaction,
        reader.membershipId,
        visible.map((announcement) => announcement.announcementId),
      );
      return visible.map((announcement) =>
        myAnnouncementView(announcement, read.has(announcement.announcementId)),
      );
    });
    return success({ items });
  },
});

/** Takes the dot off one announcement on my own list. Only one I can see. */
export const markAnnouncementReadHandler = (
  dependencies: AnnouncementsDependencies,
): CommandHandler<MarkAnnouncementRead, { readonly read: true }> => ({
  commandName: 'announcements.mark-read',
  permission: AnnouncementsPermissions.readOwn,
  validate: (command) =>
    typeof command.announcementId === 'string' && UUID.test(command.announcementId)
      ? []
      : [{ field: 'announcementId', message: 'an announcement id' }],

  handle: async (command) => {
    const reader = await dependencies.audience.reader();
    if (reader === undefined) return refusedBy('announcement_reader_unknown');
    return dependencies.unitOfWork.execute(async (transaction) => {
      const visible = await dependencies.announcements.visibleTo(transaction, reader, MY_LIMIT);
      if (!visible.some((announcement) => announcement.announcementId === command.announcementId)) {
        return notFound();
      }
      await dependencies.announcements.markRead(
        transaction,
        command.announcementId,
        reader.membershipId,
        dependencies.clock.now(),
      );
      return success({ read: true as const });
    });
  },
});
