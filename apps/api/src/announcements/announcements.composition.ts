import {
  announcementsModule,
  inLanguage,
  type AnnouncementsDependencies,
  PostgresAnnouncementRepository,
  type AnnouncementAudiencePort,
  type AnnouncementPushPort,
  type AnnouncementRecord,
  type Audience,
  type Reader,
} from '@work/announcements';
import { systemClock } from '@work/payroll';
import {
  currentContext,
  currentMembershipId,
  type UnitOfWork,
  type WorkModule,
} from '@work/kernel';

import type { IntegrationLogger } from '../integrations/email-transport.js';
import type { PushContent, PushSender } from '../notifications/push-sender.js';
import { audiencePhonesIn, audienceSizeIn, readerIn } from './announcements-audience.js';

/** What a lock screen shows of the message: its start, on one line. */
const LOCK_SCREEN_BODY = 160;

const nameOf = (error: unknown): string => (error instanceof Error ? error.name : 'UnknownError');

/** Who "me" is and how many an audience reaches. Every failure is "nobody" / "not counted". */
export class AnnouncementAudience implements AnnouncementAudiencePort {
  public constructor(private readonly unitOfWork: UnitOfWork) {}

  public async reader(): Promise<Reader | undefined> {
    const membershipId = currentMembershipId();
    if (membershipId === undefined) return undefined;
    try {
      return await this.unitOfWork.execute((transaction) => readerIn(transaction, membershipId));
    } catch {
      return undefined;
    }
  }

  public async size(audience: Audience): Promise<number | undefined> {
    try {
      return await this.unitOfWork.execute((transaction) => audienceSizeIn(transaction, audience));
    } catch {
      return undefined;
    }
  }
}

/** The title and the start of the message, in the phone's language. */
export const announcementPush = (
  announcement: AnnouncementRecord,
  language: string | undefined,
): PushContent => {
  const body = inLanguage(announcement.body, language).replace(/\s+/g, ' ').trim();
  return {
    title: inLanguage(announcement.title, language),
    body: body.length > LOCK_SCREEN_BODY ? `${body.slice(0, LOCK_SCREEN_BODY - 1)}…` : body,
    screen: 'announcements',
  };
};

/**
 * Tells the phones of everyone an announcement reaches (ADR-0097). Never in the caller's way and
 * never retried; the log carries the outcome and correlation only, never the text or a person.
 */
export class AnnouncementPush implements AnnouncementPushPort {
  public constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly push: PushSender | undefined,
    private readonly logger: IntegrationLogger,
  ) {}

  public async announce(announcement: AnnouncementRecord): Promise<void> {
    if (this.push === undefined) return;
    const correlationId = currentContext()?.correlationId ?? 'unknown';
    try {
      const phones = await this.unitOfWork.execute((transaction) =>
        audiencePhonesIn(transaction, announcement.audience),
      );
      this.logger.info(
        { outcome: 'sending', templateKey: 'announcement', phones: phones.length, correlationId },
        'push notification',
      );
      await this.push.toPhones(
        phones,
        'announcement',
        (language) => announcementPush(announcement, language),
        correlationId,
      );
    } catch (error: unknown) {
      this.logger.warn(
        { outcome: 'failed', templateKey: 'announcement', correlationId, error: nameOf(error) },
        'push notification',
      );
    }
  }
}

/** What announcements runs on: its table, who an audience reaches, the phones and the clock. */
export const announcementsDependenciesFor = (
  unitOfWork: UnitOfWork,
  push: PushSender | undefined,
  logger: IntegrationLogger,
): AnnouncementsDependencies => ({
  unitOfWork,
  announcements: new PostgresAnnouncementRepository(),
  audience: new AnnouncementAudience(unitOfWork),
  push: new AnnouncementPush(unitOfWork, push, logger),
  clock: systemClock,
});

/** Announcements' composition: its tables, who an audience reaches, and the phones. */
export const announcementsModuleFor = (
  unitOfWork: UnitOfWork,
  push: PushSender | undefined,
  logger: IntegrationLogger,
): WorkModule => announcementsModule(announcementsDependenciesFor(unitOfWork, push, logger));
