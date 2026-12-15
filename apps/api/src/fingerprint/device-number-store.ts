import type { Transaction } from '@work/kernel';

/**
 * How people are numbered on the fingerprint device (owner, 15 Dec 2026: one number per employee,
 * the employee number's digits, unless the company's devices already use other numbers). Every
 * statement runs in one company's transaction under the tenant policy (ADR-0030).
 */

export interface NumberRow {
  readonly employment_id: string;
  readonly device_number: string;
}

export const ownNumbersOn = async (transaction: Transaction): Promise<boolean> => {
  const rows = await transaction.execute<{ own_numbers: boolean }>(
    `select own_numbers from attendance_device_setting where tenant_id = $1 and deleted_at is null`,
    [transaction.tenantId],
  );
  return rows[0]?.own_numbers === true;
};

export const setOwnNumbers = async (
  transaction: Transaction,
  on: boolean,
  actor: string,
  now: Date,
): Promise<void> => {
  await transaction.execute(
    `insert into attendance_device_setting
            (tenant_id, own_numbers, created_at, created_by, updated_at, updated_by, version)
     values ($1, $2, $3, $4, $3, $4, 1)
     on conflict (tenant_id) do update
        set own_numbers = excluded.own_numbers, updated_at = excluded.updated_at,
            updated_by = excluded.updated_by, deleted_at = null, deleted_by = null,
            version = attendance_device_setting.version + 1`,
    [transaction.tenantId, on, now, actor],
  );
};

export const ownNumbers = (transaction: Transaction): Promise<readonly NumberRow[]> =>
  transaction.execute<NumberRow>(
    `select employment_id, device_number from attendance_device_number
      where tenant_id = $1 and deleted_at is null
      order by device_number
      limit 5000`,
    [transaction.tenantId],
  );

/**
 * The employments a device number means, best first. Two ways to match, and the own number wins:
 *
 * - **An own number** typed for the person (only while the company uses own numbers).
 * - **The employee number's digits** (EMP-2023-000004 is 2023000004), for anybody without an own
 *   number. Leading zeros are not dropped: 0042 and 42 are different numbers on a device too.
 *
 * Of several employments with the number (a rehire keeps no old number, but be careful) the one
 * still running, then the one that started last, comes first.
 */
/** The device number's digits without leading zeros, in SQL (parameter $2). */
const DIGITS_OF_NUMBER = "ltrim(regexp_replace($2, '[^0-9]', '', 'g'), '0')";

/**
 * In SQL: the employee number and device number ($2) may be compared by digits at all. Only when
 * one of them has no letters (222 and xxx222): yyy222 and xxx222 are different people.
 */
const DIGITS_MAY_FIT = "($2 !~ '[A-Za-z]' or e.employment_number !~ '[A-Za-z]')";

export const employmentsForNumber = async (
  transaction: Transaction,
  deviceNumber: string,
  ownNumbersUsed: boolean,
): Promise<readonly string[]> => {
  if (ownNumbersUsed) {
    const own = await transaction.execute<{ employment_id: string }>(
      `select employment_id from attendance_device_number
        where tenant_id = $1 and upper(device_number) = upper($2) and deleted_at is null`,
      [transaction.tenantId, deviceNumber],
    );
    if (own.length > 0) return own.map((row) => row.employment_id);
  }
  const rows = await transaction.execute<MatchRow>(
    `select e.id, e.employment_number, upper(e.employment_number) = upper($2) as exact,
            e.end_date is null as current
       from employment e
      where e.tenant_id = $1
        and e.deleted_at is null
        and (upper(e.employment_number) = upper($2)
             or (${DIGITS_OF_NUMBER} <> '' and ${DIGITS_MAY_FIT}
                 and ltrim(regexp_replace(e.employment_number, '[^0-9]', '', 'g'), '0')
                     = ${DIGITS_OF_NUMBER}))
        and ($3::boolean is false or not exists (
              select 1 from attendance_device_number n
               where n.tenant_id = e.tenant_id and n.employment_id = e.id and n.deleted_at is null))
      order by exact desc, e.end_date is not null, e.start_date desc
      limit 10`,
    [transaction.tenantId, deviceNumber, ownNumbersUsed],
  );
  return pickMatch(deviceNumber, rows);
};

/**
 * The employee a device number belongs to (owner, 15 Dec 2026): the same employee number, letter
 * case ignored, wins. Otherwise the same digits, leading zeros ignored (A-222 and 222, or
 * EMP-2023-000004 and 2023000004). When the digits fit more than one current employee
 * (A-222 and B-222), the number matches nobody rather than a guess: HR sees it on the list.
 * The digits fallback only ever fits a current employee, never one who has left, and never when
 * both numbers have letters (yyy222 is not xxx222).
 */
export interface MatchRow {
  readonly id: string;
  readonly employment_number: string;
  readonly exact: boolean;
  readonly current: boolean;
}

const LETTER = /[A-Za-z]/;
const digitsOf = (value: string): string => value.replace(/[^0-9]/g, '').replace(/^0+/, '');

/** Whether a device number and an employee number are the same by digits (222 and xxx222). */
export const fitsByDigits = (deviceNumber: string, employmentNumber: string): boolean => {
  if (LETTER.test(deviceNumber) && LETTER.test(employmentNumber)) return false;
  const digits = digitsOf(deviceNumber);
  return digits !== '' && digits === digitsOf(employmentNumber);
};

export const pickMatch = (deviceNumber: string, rows: readonly MatchRow[]): readonly string[] => {
  const exact = rows.filter((row) => row.exact);
  if (exact.length > 0) return exact.map((row) => row.id);
  const current = rows.filter(
    (row) => row.current && fitsByDigits(deviceNumber, row.employment_number),
  );
  return current.length === 1 ? current.map((row) => row.id) : [];
};

/** The person's current name and employee number, for the connector's Employees check. */
export const employeesFor = (
  transaction: Transaction,
  employmentIds: readonly string[],
): Promise<
  readonly {
    readonly id: string;
    readonly employment_number: string;
    readonly legal_name: Record<string, unknown> | null;
  }[]
> =>
  transaction.execute(
    `select e.id, e.employment_number, n.legal_name
       from employment e
       left join lateral (
         select pn.legal_name from person_name pn
          where pn.tenant_id = e.tenant_id and pn.person_id = e.person_id
            and pn.deleted_at is null and pn.effective_from <= now()
            and (pn.effective_to is null or pn.effective_to > now())
          order by pn.effective_from desc
          limit 1) n on true
      where e.tenant_id = $1 and e.id = any($2::uuid[]) and e.deleted_at is null`,
    [transaction.tenantId, [...new Set(employmentIds)]],
  );

export const employmentExists = async (
  transaction: Transaction,
  employmentId: string,
): Promise<boolean> => {
  const rows = await transaction.execute<{ id: string }>(
    `select id from employment where tenant_id = $1 and id = $2 and deleted_at is null`,
    [transaction.tenantId, employmentId],
  );
  return rows.length > 0;
};

/** Whether a number is already somebody else's, as an own number or as employee number digits. */
export const numberTakenByAnother = async (
  transaction: Transaction,
  deviceNumber: string,
  employmentId: string,
): Promise<boolean> => {
  const rows = await transaction.execute<{ taken: boolean }>(
    `select (exists (select 1 from attendance_device_number
                      where tenant_id = $1 and upper(device_number) = upper($2)
                        and deleted_at is null and employment_id <> $3)
          or exists (select 1 from employment e
                      where e.tenant_id = $1 and e.id <> $3 and e.deleted_at is null
                        and e.end_date is null
                        and (upper(e.employment_number) = upper($2)
                             or (${DIGITS_OF_NUMBER} <> '' and ${DIGITS_MAY_FIT}
                                 and ltrim(regexp_replace(e.employment_number, '[^0-9]', '', 'g'), '0')
                                     = ${DIGITS_OF_NUMBER}))
                        and not exists (
                          select 1 from attendance_device_number n
                           where n.tenant_id = e.tenant_id and n.employment_id = e.id
                             and n.deleted_at is null))) as taken`,
    [transaction.tenantId, deviceNumber, employmentId],
  );
  return rows[0]?.taken === true;
};

export const setOwnNumber = async (
  transaction: Transaction,
  employmentId: string,
  deviceNumber: string,
  actor: string,
  now: Date,
): Promise<void> => {
  await clearOwnNumber(transaction, employmentId, actor, now);
  await transaction.execute(
    `insert into attendance_device_number
            (tenant_id, employment_id, device_number, created_at, created_by, updated_at,
             updated_by, version)
     values ($1, $2, $3, $4, $5, $4, $5, 1)`,
    [transaction.tenantId, employmentId, deviceNumber, now, actor],
  );
};

export const clearOwnNumber = async (
  transaction: Transaction,
  employmentId: string,
  actor: string,
  now: Date,
): Promise<void> => {
  await transaction.execute(
    `update attendance_device_number
        set deleted_at = $3, deleted_by = $4, updated_at = $3, updated_by = $4,
            version = version + 1
      where tenant_id = $1 and employment_id = $2 and deleted_at is null`,
    [transaction.tenantId, employmentId, now, actor],
  );
};
