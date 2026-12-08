import type { Transaction } from '@work/kernel';
import type { Audience, Reader } from '@work/announcements';

import { MAX_PHONES_PER_MEMBER, type PushTarget } from '../notifications/push-devices.js';

/**
 * Who an announcement reaches, read straight from the tables of Identity, Employment, Organization
 * and Attendance (ADR-0097), as the push devices are (ADR-0089). Read-only, tenant-scoped twice:
 * the unit of work sets the tenant for row-level security and every statement names it as well.
 *
 * - **Departments** mean the unit and every unit under it, as the organization chart stands today.
 * - **Work sites** mean the people whose clock-in rule names the site.
 * - Only active members of the company are reached; somebody who has left is not.
 */

/** What is in force today, for an effective-dated row aliased `row`. */
const IN_FORCE = (row: string): string =>
  `${row}.deleted_at is null and ${row}.effective_from <= now()
   and (${row}.effective_to is null or ${row}.effective_to > now())`;

/** A member's linked employments. */
const LINKED = `link.status = 'linked' and link.deleted_at is null`;

/** A site rule outlives the job it was set for, so a site reaches only employments still placed. */
const STILL_EMPLOYED = `exists (
  select 1 from employment_assignment current_assignment
   where current_assignment.tenant_id = rule.tenant_id
     and current_assignment.employment_id = rule.employment_id
     and ${IN_FORCE('current_assignment')})`;

/** The caller's units, each with every unit above it, and the sites their clock-in rule names. */
export const readerIn = async (transaction: Transaction, membershipId: string): Promise<Reader> => {
  const [units, sites] = await Promise.all([
    transaction.execute<{ readonly unit_id: string }>(
      `with recursive up (unit_id) as (
         select assignment.unit_id
           from employment_link link
           join employment_assignment assignment
             on assignment.tenant_id = link.tenant_id
            and assignment.employment_id = link.employment_id
          where link.tenant_id = $1 and link.membership_id = $2 and ${LINKED}
            and ${IN_FORCE('assignment')}
         union
         select placement.parent_unit_id
           from up
           join organization_unit_placement placement
             on placement.tenant_id = $1 and placement.unit_id = up.unit_id
          where placement.parent_unit_id is not null and ${IN_FORCE('placement')}
       )
       select distinct unit_id from up`,
      [transaction.tenantId, membershipId],
    ),
    transaction.execute<{ readonly site_id: string }>(
      `select distinct rule.site_id
         from employment_link link
         join attendance_site_rule rule
           on rule.tenant_id = link.tenant_id and rule.employment_id = link.employment_id
        where link.tenant_id = $1 and link.membership_id = $2 and ${LINKED}
          and rule.mode = 'site' and rule.site_id is not null and rule.deleted_at is null
          and ${STILL_EMPLOYED}`,
      [transaction.tenantId, membershipId],
    ),
  ]);
  return {
    membershipId,
    unitIds: units.map((row) => row.unit_id),
    siteIds: sites.map((row) => row.site_id),
  };
};

/** The memberships an audience reaches, as SQL returning `membership_id`, with its parameters. */
const reached = (
  transaction: Transaction,
  audience: Audience,
): { readonly sql: string; readonly parameters: readonly unknown[] } => {
  const active = `membership.tenant_id = $1 and membership.status = 'active'
                  and membership.deleted_at is null`;
  if (audience.kind === 'everyone') {
    return {
      sql: `select membership.id as membership_id from tenant_membership membership where ${active}`,
      parameters: [transaction.tenantId],
    };
  }
  const employments =
    audience.kind === 'units'
      ? `with recursive down (unit_id) as (
           select unnest($2::uuid[])
           union
           select placement.unit_id
             from down
             join organization_unit_placement placement
               on placement.tenant_id = $1 and placement.parent_unit_id = down.unit_id
            where ${IN_FORCE('placement')}
         )
         select assignment.employment_id from employment_assignment assignment
          where assignment.tenant_id = $1 and ${IN_FORCE('assignment')}
            and assignment.unit_id in (select unit_id from down)`
      : `select rule.employment_id from attendance_site_rule rule
          where rule.tenant_id = $1 and rule.mode = 'site' and rule.deleted_at is null
            and rule.site_id = any($2::uuid[]) and ${STILL_EMPLOYED}`;
  return {
    sql: `select distinct membership.id as membership_id
            from tenant_membership membership
            join employment_link link
              on link.tenant_id = membership.tenant_id and link.membership_id = membership.id
           where ${active} and ${LINKED}
             and link.employment_id in (${employments})`,
    parameters: [transaction.tenantId, [...audience.ids]],
  };
};

/** How many people an audience reaches today. */
export const audienceSizeIn = async (
  transaction: Transaction,
  audience: Audience,
): Promise<number> => {
  const query = reached(transaction, audience);
  const rows = await transaction.execute<{ readonly people: string }>(
    `select count(*)::text as people from (${query.sql}) reached`,
    [...query.parameters],
  );
  return Number(rows[0]?.people ?? 0);
};

/** The phones of everyone an audience reaches, each phone once, newest registrations first. */
export const audiencePhonesIn = async (
  transaction: Transaction,
  audience: Audience,
): Promise<readonly PushTarget[]> => {
  const query = reached(transaction, audience);
  const rows = await transaction.execute<{ token: string; language: string | null }>(
    `select token, language from (
       select device.token, device.language,
              row_number() over (partition by device.membership_id
                                 order by device.updated_at desc) as nth
         from push_device device
        where device.tenant_id = $1
          and device.membership_id in (select membership_id from (${query.sql}) reached)
     ) phones
     where nth <= ${String(MAX_PHONES_PER_MEMBER)}`,
    [...query.parameters],
  );
  return rows.map((row) => ({
    token: row.token,
    ...(row.language === null ? {} : { language: row.language }),
  }));
};
