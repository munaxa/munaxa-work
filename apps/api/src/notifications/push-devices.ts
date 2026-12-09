import type { Transaction, UnitOfWork } from '@work/kernel';

/**
 * The phones registered for Munaxa Work push notifications (ADR-0089), in the tenant in context.
 *
 * A Firebase Cloud Messaging token addresses one installation of the app on one phone. It is kept
 * per membership, so a person who belongs to two companies is reached for each company only on the
 * phones they signed in to for it, and somebody who has left the company is not reached at all
 * (`tenant_membership.status = 'active'`).
 *
 * **Tenant-scoped twice**, as every repository here: the unit of work sets the tenant for row-level
 * security, and each statement names `transaction.tenantId` as well.
 */

export type PushPlatform = 'android' | 'ios';

export interface PushDeviceRegistration {
  readonly membershipId: string;
  readonly token: string;
  readonly platform: PushPlatform;
  readonly language?: string;
  /**
   * Whether the member can fix punches (`attendance.correct.direct`) as they register it: the
   * phone then also gets the morning's missed-punch alert for HR (owner, 9 Dec 2026).
   */
  readonly hrAttendance?: boolean;
  /** Who registered it, for the audit columns. */
  readonly actor: string;
}

export interface PushTarget {
  readonly token: string;
  readonly language?: string;
}

/** Phones kept per member; the least recently seen beyond this are forgotten. */
export const MAX_PHONES_PER_MEMBER = 10;

export const registerPushDevice = async (
  transaction: Transaction,
  registration: PushDeviceRegistration,
  now: Date,
): Promise<void> => {
  // The newest registration of a token wins: a phone handed to a colleague and signed in again
  // stops reaching its previous holder.
  await transaction.execute(
    `insert into push_device
            (tenant_id, membership_id, token, platform, language, hr_attendance,
             created_at, created_by, updated_at, updated_by, version)
     values ($1, $2, $3, $4, $5, $8, $6, $7, $6, $7, 1)
     on conflict (tenant_id, token) do update
        set membership_id = excluded.membership_id,
            platform      = excluded.platform,
            language      = excluded.language,
            hr_attendance = excluded.hr_attendance,
            updated_at    = excluded.updated_at,
            updated_by    = excluded.updated_by,
            version       = push_device.version + 1`,
    [
      transaction.tenantId,
      registration.membershipId,
      registration.token,
      registration.platform,
      registration.language ?? null,
      now,
      registration.actor,
      registration.hrAttendance === true,
    ],
  );
  await transaction.execute(
    `delete from push_device
      where tenant_id = $1 and membership_id = $2
        and id not in (
          select id from push_device
           where tenant_id = $1 and membership_id = $2
           order by updated_at desc, id desc
           limit ${String(MAX_PHONES_PER_MEMBER)})`,
    [transaction.tenantId, registration.membershipId],
  );
};

/** Sign-out: the caller may forget only their own phone. */
export const forgetPushDevice = async (
  transaction: Transaction,
  membershipId: string,
  token: string,
): Promise<void> => {
  await transaction.execute(
    `delete from push_device where tenant_id = $1 and membership_id = $2 and token = $3`,
    [transaction.tenantId, membershipId, token],
  );
};

/** The phones of a workforce user's active membership in the tenant in context. */
export const pushTargetsIn = async (
  transaction: Transaction,
  workforceUserId: string,
): Promise<readonly PushTarget[]> => {
  const rows = await transaction.execute<{ token: string; language: string | null }>(
    `select device.token, device.language
       from tenant_membership membership
       join push_device device
         on device.tenant_id = membership.tenant_id
        and device.membership_id = membership.id
      where membership.tenant_id = $1
        and membership.workforce_user_id = $2
        and membership.status = 'active'
        and membership.deleted_at is null
      order by device.updated_at desc
      limit ${String(MAX_PHONES_PER_MEMBER)}`,
    [transaction.tenantId, workforceUserId],
  );
  return rows.map((row) => ({
    token: row.token,
    ...(row.language === null ? {} : { language: row.language }),
  }));
};

/** Firebase said the token is gone (the app was removed, or its data cleared). */
export const dropPushToken = async (transaction: Transaction, token: string): Promise<void> => {
  await transaction.execute(`delete from push_device where tenant_id = $1 and token = $2`, [
    transaction.tenantId,
    token,
  ]);
};

/** The same reads and writes behind one unit of work each, for the notifiers. */
export class PushDeviceBook {
  public constructor(private readonly unitOfWork: UnitOfWork) {}

  public targetsOf(workforceUserId: string): Promise<readonly PushTarget[]> {
    return this.unitOfWork.execute((transaction) => pushTargetsIn(transaction, workforceUserId));
  }

  public drop(token: string): Promise<void> {
    return this.unitOfWork.execute((transaction) => dropPushToken(transaction, token));
  }
}
