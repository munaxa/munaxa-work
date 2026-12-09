import { randomUUID } from 'node:crypto';

import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { runInContext, type MachineContext, type Transaction, type UnitOfWork } from '@work/kernel';
import type { Pool } from 'pg';

import type { Integrations } from '../integrations/integrations.js';
import { INTEGRATIONS } from '../integrations/integrations.provider.js';
import { LicensingGate } from '../licensing/licensing.gate.js';
import type { PushContent } from '../notifications/push-sender.js';
import type { PushTarget } from '../notifications/push-devices.js';
import { DATABASE_POOL, UNIT_OF_WORK } from '../persistence/database.module.js';

/**
 * Missed-punch alerts (owner, 9 Dec 2026, card "Yes, alert both"): the morning after a day with a
 * clock-in or clock-out missing, the employee's phones are told, and so are the phones of the HR
 * officers who fix punches. Home and the admin home show the same missed punches as ordinary reads.
 *
 * Every five minutes the API asks which companies have a day to alert (after 07:00 in the day's own
 * zone, for the last two days), through the one function that may look across companies
 * (migration 20261209160000). For each, as that company's machine, it claims the days in the alert
 * ledger (`insert ... on conflict do nothing returning`): only the copy whose insert wins sends, so
 * a day is alerted once however many API copies run. A failure is logged by outcome and step, never
 * a person or a date, and the next check tries again; a day whose alert was claimed but not
 * delivered is not retried, as no push is (ADR-0089). A company whose licence refuses Attendance is
 * skipped, as its readers would be.
 *
 * The push says no name and no date, like every push (ADR-0089).
 */

export const EVERY_FIVE_MINUTES = 5 * 60_000;

const SCHEDULER = 'system:missed-punch-alerts';

const nameOf = (error: unknown): string => (error instanceof Error ? error.name : 'UnknownError');

/** The companies with a missed punch to alert now: identifiers only. */
export const dueTenants = async (pool: Pool): Promise<readonly string[]> => {
  const result = await pool.query<{ tenant_id: string }>(
    'select tenant_id from app_missed_punch_due_tenants()',
  );
  return result.rows.map((row) => row.tenant_id);
};

/** As the licence sees it: a read in Attendance. */
const ALERT = {
  kind: 'query',
  name: 'attendance.missed-punch-alert',
  permission: 'attendance.read',
} as const;

const machineFor = (tenantId: string): MachineContext => ({
  machine: true,
  tenantId,
  executionIdentity: SCHEDULER,
  correlationId: `missed-punch-alerts:${randomUUID()}`,
});

export interface ClaimedMissedPunch {
  readonly employment_id: string;
}

/**
 * Claims this company's missed punches that are due, in its own transaction under the tenant
 * policy, and answers the jobs they belong to. The same rule as the cross-company function.
 */
export const claimDueMissedPunches = (
  transaction: Transaction,
  now: Date,
): Promise<readonly ClaimedMissedPunch[]> =>
  transaction.execute<ClaimedMissedPunch>(
    `insert into attendance_missed_punch_alert
            (tenant_id, attendance_day_id, employment_id, attendance_date, kind, alerted_at,
             created_at, created_by, updated_at, updated_by, version)
     select e.tenant_id, e.attendance_day_id, e.employment_id, e.attendance_date, e.kind, $2,
            $2, $3, $2, $3, 1
       from attendance_day_exception e
       join attendance_day d on d.id = e.attendance_day_id and d.tenant_id = e.tenant_id
      where e.tenant_id = $1
        and e.state = 'open'
        and e.deleted_at is null
        and e.kind in ('missing_clock_in', 'missing_clock_out')
        and e.attendance_date >= ($2::timestamptz at time zone d.zone)::date - 2
        and e.attendance_date < ($2::timestamptz at time zone d.zone)::date
        and date_part('hour', $2::timestamptz at time zone d.zone) >= 7
     on conflict (tenant_id, attendance_day_id, kind) do nothing
     returning employment_id`,
    [transaction.tenantId, now, SCHEDULER],
  );

/** The phones of whoever holds these jobs now, through their active employment links. */
export const phonesOfJobs = async (
  transaction: Transaction,
  employmentIds: readonly string[],
): Promise<readonly PushTarget[]> => {
  if (employmentIds.length === 0) return [];
  const rows = await transaction.execute<{ token: string; language: string | null }>(
    `select distinct device.token, device.language
       from employment_link link
       join tenant_membership membership
         on membership.tenant_id = link.tenant_id and membership.id = link.membership_id
       join push_device device
         on device.tenant_id = link.tenant_id and device.membership_id = link.membership_id
      where link.tenant_id = $1
        and link.employment_id = any($2::uuid[])
        and link.status = 'active'
        and link.deleted_at is null
        and membership.status = 'active'
        and membership.deleted_at is null`,
    [transaction.tenantId, [...new Set(employmentIds)]],
  );
  return rows.map((row) => ({
    token: row.token,
    ...(row.language === null ? {} : { language: row.language }),
  }));
};

/** The phones of members who could fix punches when they registered them (HR officers). */
export const phonesOfHr = async (transaction: Transaction): Promise<readonly PushTarget[]> => {
  const rows = await transaction.execute<{ token: string; language: string | null }>(
    `select device.token, device.language
       from push_device device
       join tenant_membership membership
         on membership.tenant_id = device.tenant_id and membership.id = device.membership_id
      where device.tenant_id = $1
        and device.hr_attendance
        and membership.status = 'active'
        and membership.deleted_at is null
      limit 200`,
    [transaction.tenantId],
  );
  return rows.map((row) => ({
    token: row.token,
    ...(row.language === null ? {} : { language: row.language }),
  }));
};

const arabic = (language: string | undefined): boolean =>
  language?.toLowerCase().startsWith('ar') === true;

/** What the employee's phone says: no name, no date (ADR-0089). Opens the missed punches. */
export const employeeAlert = (language: string | undefined): PushContent =>
  arabic(language)
    ? {
        title: 'لديك بصمة ناقصة',
        body: 'ينقص تسجيل دخول أو خروج في يوم سابق. افتح التطبيق، واطلب من الموارد البشرية إضافته.',
        screen: 'missed-punches',
      }
    : {
        title: 'You missed a punch',
        body: 'A clock-in or clock-out is missing from a recent day. Open the app, and ask HR to add it.',
        screen: 'missed-punches',
      };

/** What an HR officer's phone says: how many to fix, nobody named. */
export const hrAlert = (count: number, language: string | undefined): PushContent =>
  arabic(language)
    ? {
        title: 'بصمات ناقصة للتصحيح',
        body: `ينقص ${String(count)} من تسجيلات الدخول أو الخروج. صحّحها في Munaxa Work.`,
        screen: 'home',
      }
    : {
        title: 'Missed punches to fix',
        body: `${String(count)} clock-in or clock-out ${count === 1 ? 'is' : 'are'} missing. Fix them in Munaxa Work.`,
        screen: 'home',
      };

@Injectable()
export class MissedPunchAlerts implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  public constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(INTEGRATIONS) private readonly integrations: Integrations,
    @Inject(LicensingGate) private readonly licensing: Pick<LicensingGate, 'admit'>,
  ) {}

  /** The clock; replaced in tests. */
  public now: () => Date = () => new Date();

  public onApplicationBootstrap(): void {
    // Without a push transport there is nobody to tell: Home and the admin home still show them.
    if (this.integrations.push === undefined) return;
    this.timer = setInterval(() => void this.tick(), EVERY_FIVE_MINUTES);
    this.timer.unref();
  }

  public onApplicationShutdown(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }

  /** One check. Public so a test can run it without waiting. */
  public async tick(): Promise<void> {
    if (this.running || this.integrations.push === undefined) return;
    this.running = true;
    try {
      for (const tenantId of await dueTenants(this.pool)) {
        await this.alert(tenantId);
      }
    } catch (error: unknown) {
      this.warn('find-due', undefined, error);
    } finally {
      this.running = false;
    }
  }

  private async alert(tenantId: string): Promise<void> {
    const push = this.integrations.push;
    if (push === undefined) return;
    const context = machineFor(tenantId);
    try {
      await runInContext(context, async () => {
        await this.licensing.admit(ALERT);
        const found = await this.unitOfWork.execute(async (transaction) => {
          const claimed = await claimDueMissedPunches(transaction, this.now());
          if (claimed.length === 0) return undefined;
          const jobs = claimed.map((row) => row.employment_id);
          return {
            count: claimed.length,
            employees: await phonesOfJobs(transaction, jobs),
            hr: await phonesOfHr(transaction),
          };
        });
        if (found === undefined) return;
        await push.toPhones(
          found.employees,
          'attendance.missed-punch',
          employeeAlert,
          context.correlationId,
        );
        await push.toPhones(
          found.hr,
          'attendance.missed-punches-hr',
          (language) => hrAlert(found.count, language),
          context.correlationId,
        );
      });
    } catch (error: unknown) {
      this.warn('alert', context.correlationId, error);
    }
  }

  private warn(step: string, correlationId: string | undefined, error: unknown): void {
    this.integrations.logger.warn(
      {
        outcome: 'failed',
        step,
        ...(correlationId === undefined ? {} : { correlationId }),
        error: nameOf(error),
      },
      'missed punch alerts',
    );
  }
}
