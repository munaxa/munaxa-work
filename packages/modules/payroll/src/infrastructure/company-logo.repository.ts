import { auditForInsert } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type { CompanyLogoFile, CompanyLogoStore } from '../application/company-logo-port.js';
import type { LogoMediaType } from '../domain/company-logo.js';

/** The company logo on payslips, in `payroll_company_logo`: one row per tenant. */
export class PostgresCompanyLogoRepository implements CompanyLogoStore {
  public async replace(
    transaction: Transaction,
    logo: { readonly id: string; readonly sha256: string } & CompanyLogoFile,
  ): Promise<void> {
    const audit = auditForInsert(new Date());
    await transaction.execute(
      `insert into payroll_company_logo (id, tenant_id, media_type, size_bytes, sha256, content,
                                         created_at, created_by, updated_at, updated_by, version)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $7, $8, 0)
       on conflict (tenant_id) do update
          set id = excluded.id, media_type = excluded.media_type, size_bytes = excluded.size_bytes,
              sha256 = excluded.sha256, content = excluded.content, updated_at = excluded.updated_at,
              updated_by = excluded.updated_by, deleted_at = null, deleted_by = null,
              version = payroll_company_logo.version + 1`,
      [
        logo.id,
        transaction.tenantId,
        logo.mediaType,
        logo.content.byteLength,
        logo.sha256,
        Buffer.from(logo.content),
        audit.created_at,
        audit.created_by,
      ],
    );
  }

  public async remove(transaction: Transaction): Promise<void> {
    await transaction.execute(`delete from payroll_company_logo where tenant_id = $1`, [
      transaction.tenantId,
    ]);
  }

  public async read(transaction: Transaction): Promise<CompanyLogoFile | undefined> {
    const rows = await transaction.execute<{
      readonly media_type: string;
      readonly content: Buffer;
    }>(
      `select media_type, content from payroll_company_logo
        where tenant_id = $1 and deleted_at is null`,
      [transaction.tenantId],
    );
    const row = rows[0];
    return row === undefined
      ? undefined
      : { mediaType: row.media_type as LogoMediaType, content: new Uint8Array(row.content) };
  }

  public async exists(transaction: Transaction): Promise<boolean> {
    const rows = await transaction.execute<{ readonly found: number }>(
      `select 1 as found from payroll_company_logo where tenant_id = $1 and deleted_at is null`,
      [transaction.tenantId],
    );
    return rows.length > 0;
  }
}
