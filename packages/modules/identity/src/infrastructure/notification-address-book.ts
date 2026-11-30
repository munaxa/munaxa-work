import type { Transaction, UnitOfWork } from '@work/kernel';

import type {
  NotificationAddress,
  NotificationAddressBook,
} from '../contracts/notification-address-book.js';

interface AddressRow {
  readonly business_email: string | null;
  readonly language: string | null;
}

/**
 * The notification address of a workforce user, read from Identity's own tables in the tenant in
 * context (H-6).
 *
 * **Tenant-scoped twice.** The unit of work sets the tenant for row-level security, and the query
 * names `transaction.tenantId` as well, the same belt and braces every repository here uses. An
 * address is never looked up across tenants: a person who belongs to two companies is reached at
 * the business address each company recorded for them.
 *
 * **Active memberships only.** Somebody who has left the company is not sent its mail.
 */
export class PostgresNotificationAddressBook implements NotificationAddressBook {
  public constructor(private readonly unitOfWork: UnitOfWork) {}

  public addressOf(workforceUserId: string): Promise<NotificationAddress | undefined> {
    return this.unitOfWork.execute((transaction) => addressIn(transaction, workforceUserId));
  }
}

export const addressIn = async (
  transaction: Transaction,
  workforceUserId: string,
): Promise<NotificationAddress | undefined> => {
  const rows = await transaction.execute<AddressRow>(
    `select profile.business_email, preference.language
       from tenant_membership membership
       left join business_profile profile
         on profile.tenant_id = membership.tenant_id
        and profile.membership_id = membership.id
        and profile.deleted_at is null
       left join user_preference preference
         on preference.tenant_id = membership.tenant_id
        and preference.membership_id = membership.id
        and preference.deleted_at is null
      where membership.tenant_id = $1
        and membership.workforce_user_id = $2
        and membership.status = 'active'
        and membership.deleted_at is null
      limit 1`,
    [transaction.tenantId, workforceUserId],
  );
  const row = rows[0];

  if (row === undefined || row.business_email === null || row.business_email.trim() === '') {
    return undefined;
  }
  return {
    email: row.business_email,
    ...(row.language === null ? {} : { language: row.language }),
  };
};
