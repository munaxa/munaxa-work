import type { Transaction } from '@work/kernel';

import type { AnnouncementRecord, AnnouncementState, Audience } from '../domain/announcement.js';

/** Who the caller is for announcements: their membership, units (with those above) and sites. */
export interface Reader {
  readonly membershipId: string;
  readonly unitIds: readonly string[];
  readonly siteIds: readonly string[];
}

/** The `announcement` and `announcement_read` tables. */
export interface AnnouncementStore {
  insert(transaction: Transaction, announcement: AnnouncementRecord): Promise<void>;
  byId(transaction: Transaction, announcementId: string): Promise<AnnouncementRecord | undefined>;
  /** `false` when the version moved: somebody else changed it first. */
  update(
    transaction: Transaction,
    announcement: AnnouncementRecord,
    expectedVersion: number,
  ): Promise<boolean>;
  page(
    transaction: Transaction,
    filter: { readonly state?: AnnouncementState },
    page: { readonly limit: number; readonly offset: number },
  ): Promise<{ readonly items: readonly AnnouncementRecord[]; readonly total: number }>;
  /**
   * Scheduled announcements whose time has come become sent, each exactly once: the rows this
   * call changed are returned, so only one caller tells the phones.
   */
  releaseDue(transaction: Transaction, now: Date): Promise<readonly AnnouncementRecord[]>;
  /** Sent announcements meant for this reader, newest first. */
  visibleTo(
    transaction: Transaction,
    reader: Reader,
    limit: number,
  ): Promise<readonly AnnouncementRecord[]>;
  /** Which of these the reader marked read. */
  readBy(
    transaction: Transaction,
    membershipId: string,
    announcementIds: readonly string[],
  ): Promise<ReadonlySet<string>>;
  markRead(
    transaction: Transaction,
    announcementId: string,
    membershipId: string,
    at: Date,
  ): Promise<void>;
}

/** Who "me" is and who an audience reaches, from Identity, Employment, Organization, Attendance. */
export interface AnnouncementAudiencePort {
  /** `undefined`: the caller is nobody we can place, and sees only announcements for everyone. */
  reader(): Promise<Reader | undefined>;
  /** How many people the audience reaches today; `undefined` when it could not be counted. */
  size(audience: Audience): Promise<number | undefined>;
}

/**
 * Tells the phones of everyone the announcement reaches. Never in the caller's way: failures are
 * logged and swallowed, and a lost notification is not retried (the announcement is still shown).
 */
export interface AnnouncementPushPort {
  announce(announcement: AnnouncementRecord): Promise<void>;
}

export interface Clock {
  now(): Date;
}
