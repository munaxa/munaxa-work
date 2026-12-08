import { success, uuidV7, type Command, type CommandHandler } from '@work/kernel';

import {
  checkedContent,
  isEditable,
  plannedDelivery,
  type AnnouncementRecord,
  type Audience,
  type Bilingual,
} from '../domain/announcement.js';
import { conflicted, currentActor, notFound, refusedBy, UUID } from './announcements-context.js';
import { AnnouncementsPermissions } from './announcements-permissions.js';
import type { AnnouncementsDependencies } from './announcements-dependencies.js';

/**
 * HR writing announcements (owner, 8 Dec 2026): save a draft, send now, or set a time; change one
 * that has not gone out; withdraw one, which takes it off everybody's list. A sent announcement is
 * never edited: what people read stays what was sent.
 */

interface Written {
  readonly title: Bilingual;
  readonly body: Bilingual;
  readonly audience: Audience;
  /** `draft`, `now` or `later`. */
  readonly delivery: string;
  /** ISO 8601, for `later`. */
  readonly publishAt?: string;
}

export interface CreateAnnouncement extends Command, Written {
  readonly commandName: 'announcements.create';
}

export interface UpdateAnnouncement extends Command, Written {
  readonly commandName: 'announcements.update';
  readonly announcementId: string;
  readonly expectedVersion: number;
}

export interface WithdrawAnnouncement extends Command {
  readonly commandName: 'announcements.withdraw';
  readonly announcementId: string;
  readonly expectedVersion: number;
}

type Saved = { readonly announcementId: string; readonly state: string; readonly version: number };

const writtenFailures = (command: Written): { field: string; message: string }[] => [
  ...(typeof command.delivery === 'string'
    ? []
    : [{ field: 'delivery', message: 'draft, now or later' }]),
  ...(typeof command.audience === 'object' && command.audience !== null
    ? []
    : [{ field: 'audience', message: 'everyone, units or sites' }]),
];

/** Content and timing checked together, so a refusal names the first thing to fix. */
const planned = (dependencies: AnnouncementsDependencies, command: Written) => {
  const content = checkedContent(command);
  if (!content.ok) return content;
  const delivery = plannedDelivery(command.delivery, command.publishAt, dependencies.clock.now());
  return delivery.ok
    ? { ok: true as const, value: { ...content.value, ...delivery.value } }
    : delivery;
};

/** Tells the phones once the row is committed; a "now" send is the only one that does it here. */
const announceIfSent = (dependencies: AnnouncementsDependencies, record: AnnouncementRecord) => {
  if (record.state === 'sent') void dependencies.push.announce(record);
};

export const createAnnouncementHandler = (
  dependencies: AnnouncementsDependencies,
): CommandHandler<CreateAnnouncement, Saved> => ({
  commandName: 'announcements.create',
  permission: AnnouncementsPermissions.manage,
  validate: writtenFailures,

  handle: async (command) => {
    const plan = planned(dependencies, command);
    if (!plan.ok) return refusedBy(plan.reason);
    const now = dependencies.clock.now();
    const record: AnnouncementRecord = {
      announcementId: uuidV7(),
      ...plan.value,
      createdAt: now,
      createdBy: currentActor(),
      updatedAt: now,
      version: 1,
    };
    await dependencies.unitOfWork.execute((transaction) =>
      dependencies.announcements.insert(transaction, record),
    );
    announceIfSent(dependencies, record);
    return success({ announcementId: record.announcementId, state: record.state, version: 1 });
  },
});

export const updateAnnouncementHandler = (
  dependencies: AnnouncementsDependencies,
): CommandHandler<UpdateAnnouncement, Saved> => ({
  commandName: 'announcements.update',
  permission: AnnouncementsPermissions.manage,
  validate: (command) => [
    ...writtenFailures(command),
    ...(typeof command.announcementId === 'string' && UUID.test(command.announcementId)
      ? []
      : [{ field: 'announcementId', message: 'an announcement id' }]),
    ...(Number.isInteger(command.expectedVersion)
      ? []
      : [{ field: 'expectedVersion', message: 'the version you saw' }]),
  ],

  handle: async (command) => {
    const plan = planned(dependencies, command);
    if (!plan.ok) return refusedBy(plan.reason);
    const outcome = await dependencies.unitOfWork.execute(async (transaction) => {
      const held = await dependencies.announcements.byId(transaction, command.announcementId);
      if (held === undefined) return notFound<AnnouncementRecord>();
      if (!isEditable(held.state))
        return refusedBy<AnnouncementRecord>('announcement_already_sent');
      const next: AnnouncementRecord = {
        announcementId: held.announcementId,
        createdAt: held.createdAt,
        createdBy: held.createdBy,
        ...plan.value,
        updatedAt: dependencies.clock.now(),
        version: held.version + 1,
      };
      const changed = await dependencies.announcements.update(
        transaction,
        next,
        command.expectedVersion,
      );
      return changed ? success(next) : conflicted<AnnouncementRecord>('announcement_changed');
    });
    if (!outcome.ok) return outcome;
    announceIfSent(dependencies, outcome.value);
    const { announcementId, state, version } = outcome.value;
    return success({ announcementId, state, version });
  },
});

export const withdrawAnnouncementHandler = (
  dependencies: AnnouncementsDependencies,
): CommandHandler<WithdrawAnnouncement, Saved> => ({
  commandName: 'announcements.withdraw',
  permission: AnnouncementsPermissions.manage,
  validate: (command) => [
    ...(typeof command.announcementId === 'string' && UUID.test(command.announcementId)
      ? []
      : [{ field: 'announcementId', message: 'an announcement id' }]),
    ...(Number.isInteger(command.expectedVersion)
      ? []
      : [{ field: 'expectedVersion', message: 'the version you saw' }]),
  ],

  handle: (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const held = await dependencies.announcements.byId(transaction, command.announcementId);
      if (held === undefined) return notFound();
      if (held.state === 'withdrawn') return refusedBy('announcement_already_withdrawn');
      const next: AnnouncementRecord = {
        ...held,
        state: 'withdrawn',
        updatedAt: dependencies.clock.now(),
        version: held.version + 1,
      };
      const changed = await dependencies.announcements.update(
        transaction,
        next,
        command.expectedVersion,
      );
      return changed
        ? success({ announcementId: next.announcementId, state: next.state, version: next.version })
        : conflicted('announcement_changed');
    }),
});
