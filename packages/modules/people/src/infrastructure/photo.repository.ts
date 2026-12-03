import { auditForInsert } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type { PhotoStore } from '../application/people-ports.js';
import type { PersonPhotoState, PhotoMediaType } from '../domain/person-photo.js';

/**
 * Profile pictures (3 Dec 2026), in `person_photo`.
 *
 * One row per person, replaced in place: a new picture takes the row over in one statement, so two
 * uploads racing for one person leave one picture, never two. The `content` column is selected
 * only by `content`, after the caller was allowed the person, and only for the picture the person
 * record names.
 */
export class PersonPhotoRepository implements PhotoStore {
  public async replace(
    transaction: Transaction,
    state: PersonPhotoState,
    content: Uint8Array,
  ): Promise<void> {
    const audit = auditForInsert(new Date());
    await transaction.execute(
      `insert into person_photo (id, tenant_id, person_id, media_type, size_bytes, sha256, content,
                                 created_at, created_by, updated_at, updated_by, version)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $8, $9, 0)
       on conflict (tenant_id, person_id) do update
          set id = excluded.id, media_type = excluded.media_type, size_bytes = excluded.size_bytes,
              sha256 = excluded.sha256, content = excluded.content, updated_at = excluded.updated_at,
              updated_by = excluded.updated_by, deleted_at = null, deleted_by = null,
              version = person_photo.version + 1`,
      [
        state.id,
        state.tenantId,
        state.personId,
        state.mediaType,
        state.sizeBytes,
        state.sha256,
        Buffer.from(content),
        audit.created_at,
        audit.created_by,
      ],
    );
  }

  /**
   * Deletes the row, not only marks it: a removed picture must not stay readable in the table or
   * its backups' future (review M-1).
   */
  public async remove(transaction: Transaction, personId: string): Promise<void> {
    await transaction.execute(`delete from person_photo where tenant_id = $1 and person_id = $2`, [
      transaction.tenantId,
      personId,
    ]);
  }

  public async content(
    transaction: Transaction,
    personId: string,
    photoId: string,
  ): Promise<{ readonly mediaType: PhotoMediaType; readonly content: Uint8Array } | undefined> {
    const rows = await transaction.execute<{
      readonly media_type: string;
      readonly content: Buffer;
    }>(
      `select media_type, content from person_photo
        where tenant_id = $1 and person_id = $2 and id = $3 and deleted_at is null`,
      [transaction.tenantId, personId, photoId],
    );
    const row = rows[0];
    return row === undefined
      ? undefined
      : { mediaType: row.media_type as PhotoMediaType, content: new Uint8Array(row.content) };
  }
}
