import { auditForInsert, auditForUpdate } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type {
  AnnouncementRecord,
  AnnouncementState,
  AudienceKind,
  Bilingual,
} from '../domain/announcement.js';
import type { AnnouncementStore, Reader } from '../application/announcements-ports.js';

/**
 * The `announcement` and `announcement_read` tables. Every statement binds the tenant; row-level
 * security filters again. No statement here counts or lists who read an announcement: the owner
 * chose no read count, so the only read of `announcement_read` is a reader's own marks.
 */

interface AnnouncementRow {
  readonly id: string;
  readonly title: Bilingual;
  readonly body: Bilingual;
  readonly audience_kind: string;
  readonly audience_ids: readonly string[] | null;
  readonly state: string;
  readonly publish_at: Date | null;
  readonly created_at: Date;
  readonly created_by: string;
  readonly updated_at: Date;
  readonly version: number;
}

/** How many planned announcements one release sends at most. */
const RELEASE_BATCH = 20;

/** Who a scheduled release is recorded as: the schedule, not a person. */
const RELEASED_BY = 'system:announcements-schedule';

const COLUMNS = `id, title, body, audience_kind, audience_ids, state, publish_at, created_at,
  created_by, updated_at, version`;

const recordOf = (row: AnnouncementRow): AnnouncementRecord => ({
  announcementId: row.id,
  title: row.title,
  body: row.body,
  audience: { kind: row.audience_kind as AudienceKind, ids: [...(row.audience_ids ?? [])] },
  state: row.state as AnnouncementState,
  ...(row.publish_at === null ? {} : { publishAt: row.publish_at }),
  createdAt: row.created_at,
  createdBy: row.created_by,
  updatedAt: row.updated_at,
  version: Number(row.version),
});

export class PostgresAnnouncementRepository implements AnnouncementStore {
  public async insert(transaction: Transaction, announcement: AnnouncementRecord): Promise<void> {
    const audit = auditForInsert(announcement.createdAt);
    await transaction.execute(
      `insert into announcement (id, tenant_id, title, body, audience_kind, audience_ids, state,
                                 publish_at, created_at, created_by, updated_at, updated_by, version)
       values ($1, $2, $3::jsonb, $4::jsonb, $5, $6::uuid[], $7, $8, $9, $10, $9, $10, $11)`,
      [
        announcement.announcementId,
        transaction.tenantId,
        JSON.stringify(announcement.title),
        JSON.stringify(announcement.body),
        announcement.audience.kind,
        [...announcement.audience.ids],
        announcement.state,
        announcement.publishAt ?? null,
        audit.created_at,
        audit.created_by,
        announcement.version,
      ],
    );
  }

  public async byId(
    transaction: Transaction,
    announcementId: string,
  ): Promise<AnnouncementRecord | undefined> {
    const rows = await transaction.execute<AnnouncementRow>(
      `select ${COLUMNS} from announcement
        where tenant_id = $1 and id = $2 and deleted_at is null`,
      [transaction.tenantId, announcementId],
    );
    return rows[0] === undefined ? undefined : recordOf(rows[0]);
  }

  public async update(
    transaction: Transaction,
    announcement: AnnouncementRecord,
    expectedVersion: number,
  ): Promise<boolean> {
    const audit = auditForUpdate(announcement.updatedAt);
    // Only a row that has not gone out can change its words; withdrawing is the one change a sent
    // row takes. The state check is here as well as in the handler, so a send that happened in
    // between is never overwritten.
    const rows = await transaction.execute<{ readonly id: string }>(
      `update announcement
          set title = $3::jsonb, body = $4::jsonb, audience_kind = $5, audience_ids = $6::uuid[],
              state = $7, publish_at = $8, updated_at = $9, updated_by = $10, version = version + 1
        where tenant_id = $1 and id = $2 and version = $11 and deleted_at is null
          and (state in ('draft', 'scheduled') or ($7 = 'withdrawn' and state <> 'withdrawn'))
       returning id`,
      [
        transaction.tenantId,
        announcement.announcementId,
        JSON.stringify(announcement.title),
        JSON.stringify(announcement.body),
        announcement.audience.kind,
        [...announcement.audience.ids],
        announcement.state,
        announcement.publishAt ?? null,
        audit.updated_at,
        audit.updated_by,
        expectedVersion,
      ],
    );
    return rows.length === 1;
  }

  public async page(
    transaction: Transaction,
    filter: { readonly state?: AnnouncementState },
    page: { readonly limit: number; readonly offset: number },
  ): Promise<{ readonly items: readonly AnnouncementRecord[]; readonly total: number }> {
    const where = `tenant_id = $1 and deleted_at is null and ($2::text is null or state = $2::text)`;
    const parameters = [transaction.tenantId, filter.state ?? null];
    const [rows, counted] = await Promise.all([
      transaction.execute<AnnouncementRow>(
        `select ${COLUMNS} from announcement where ${where}
          order by created_at desc, id desc limit $3 offset $4`,
        [...parameters, page.limit, page.offset],
      ),
      transaction.execute<{ readonly total: string }>(
        `select count(*)::text as total from announcement where ${where}`,
        parameters,
      ),
    ]);
    return { items: rows.map(recordOf), total: Number(counted[0]?.total ?? 0) };
  }

  public async releaseDue(
    transaction: Transaction,
    now: Date,
  ): Promise<readonly AnnouncementRecord[]> {
    // One conditional update: two readers at the same moment cannot both release the same row,
    // so the phones are told once. Stamped as the release at its own time, never as the reader
    // whose request happened to run it: who opened the app first is not HR's to learn (review L-1).
    // At most RELEASE_BATCH at a time, oldest first, so one burst of planned announcements cannot
    // start an unbounded number of pushes at once; the rest go at the next read or minute
    // (review L-2). SKIP LOCKED: a row another release is taking is that release's to tell.
    const rows = await transaction.execute<AnnouncementRow>(
      `update announcement
          set state = 'sent', updated_at = publish_at, updated_by = $3, version = version + 1
        where id in (
          select id from announcement
           where tenant_id = $1 and state = 'scheduled' and publish_at <= $2 and deleted_at is null
           order by publish_at, id
           limit $4
           for update skip locked)
          and state = 'scheduled'
       returning ${COLUMNS}`,
      [transaction.tenantId, now, RELEASED_BY, RELEASE_BATCH],
    );
    return rows.map(recordOf);
  }

  public async visibleTo(
    transaction: Transaction,
    reader: Reader,
    limit: number,
  ): Promise<readonly AnnouncementRecord[]> {
    const rows = await transaction.execute<AnnouncementRow>(
      `select ${COLUMNS} from announcement
        where tenant_id = $1 and state = 'sent' and deleted_at is null
          and (audience_kind = 'everyone'
               or (audience_kind = 'units' and audience_ids && $2::uuid[])
               or (audience_kind = 'sites' and audience_ids && $3::uuid[]))
        order by publish_at desc, id desc
        limit $4`,
      [transaction.tenantId, [...reader.unitIds], [...reader.siteIds], limit],
    );
    return rows.map(recordOf);
  }

  public async readBy(
    transaction: Transaction,
    membershipId: string,
    announcementIds: readonly string[],
  ): Promise<ReadonlySet<string>> {
    if (announcementIds.length === 0) return new Set();
    const rows = await transaction.execute<{ readonly announcement_id: string }>(
      `select announcement_id from announcement_read
        where tenant_id = $1 and membership_id = $2 and announcement_id = any($3::uuid[])
          and deleted_at is null`,
      [transaction.tenantId, membershipId, [...announcementIds]],
    );
    return new Set(rows.map((row) => row.announcement_id));
  }

  public async markRead(
    transaction: Transaction,
    announcementId: string,
    membershipId: string,
    at: Date,
  ): Promise<void> {
    const audit = auditForInsert(at);
    // Opening it twice keeps the first time.
    await transaction.execute(
      `insert into announcement_read (tenant_id, announcement_id, membership_id, read_at,
                                      created_at, created_by, updated_at, updated_by, version)
       values ($1, $2, $3, $4, $4, $5, $4, $5, 1)
       on conflict (tenant_id, announcement_id, membership_id) do nothing`,
      [transaction.tenantId, announcementId, membershipId, at, audit.created_by],
    );
  }
}
