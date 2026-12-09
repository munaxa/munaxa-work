import { describe, expect, it } from 'vitest';
import { currentContext, type Transaction, type UnitOfWork } from '@work/kernel';
import type { Pool } from 'pg';

import type { Integrations } from '../integrations/integrations.js';
import type { PushContent } from '../notifications/push-sender.js';
import type { PushTarget } from '../notifications/push-devices.js';
import { employeeAlert, hrAlert, MissedPunchAlerts } from './missed-punch-alerts.js';

/** Owner, 9 Dec 2026 ("Yes, alert both"): the morning after, the employee and HR are told. */

const TENANT_A = '0193b3a0-0000-7000-8000-00000000000a';
const TENANT_B = '0193b3a0-0000-7000-8000-00000000000b';

interface Sent {
  readonly key: string;
  readonly tokens: readonly string[];
  readonly content: PushContent;
}

const harness = (options: { claimed: number; refused?: string; push?: boolean }) => {
  const sent: Sent[] = [];
  const statements: string[] = [];
  const warnings: Record<string, unknown>[] = [];
  const pool = {
    query: () => Promise.resolve({ rows: [{ tenant_id: TENANT_A }, { tenant_id: TENANT_B }] }),
  } as unknown as Pool;
  const unitOfWork: UnitOfWork = {
    execute: <T>(work: (transaction: Transaction) => Promise<T>): Promise<T> => {
      const context = currentContext();
      const tenantId = context !== undefined && 'tenantId' in context ? context.tenantId : '';
      return work({
        tenantId,
        collect: () => undefined,
        execute: <R>(statement: string) => {
          statements.push(statement);
          if (statement.includes('insert into attendance_missed_punch_alert')) {
            return Promise.resolve(
              Array.from({ length: options.claimed }, () => ({ employment_id: 'job-1' })) as R[],
            );
          }
          if (statement.includes('device.hr_attendance')) {
            return Promise.resolve([{ token: 'hr-phone', language: 'ar' }] as R[]);
          }
          return Promise.resolve([{ token: 'employee-phone', language: null }] as R[]);
        },
      });
    },
  };
  const push =
    options.push === false
      ? undefined
      : {
          toPhones: (
            targets: readonly PushTarget[],
            key: string,
            content: (language: string | undefined) => PushContent,
          ) => {
            sent.push({
              key,
              tokens: targets.map((target) => target.token),
              content: content(targets[0]?.language),
            });
            return Promise.resolve();
          },
        };
  const integrations = {
    push,
    logger: {
      info: () => undefined,
      warn: (fields: Record<string, unknown>) => {
        warnings.push(fields);
      },
    },
  } as unknown as Integrations;
  const alerts = new MissedPunchAlerts(pool, unitOfWork, integrations, {
    admit: () => {
      const context = currentContext();
      return context !== undefined && 'tenantId' in context && context.tenantId === options.refused
        ? Promise.reject(new Error('NotEntitled'))
        : Promise.resolve();
    },
  });
  return { alerts, sent, statements, warnings };
};

describe('MissedPunchAlerts', () => {
  it('tells the employee and the HR officers, per company, once per claimed day', async () => {
    const { alerts, sent } = harness({ claimed: 2 });
    await alerts.tick();

    expect(sent.filter((one) => one.key === 'attendance.missed-punch')).toHaveLength(2);
    const hr = sent.find((one) => one.key === 'attendance.missed-punches-hr');
    expect(hr?.tokens).toEqual(['hr-phone']);
    expect(hr?.content.body).toContain('2');
    expect(sent.find((one) => one.key === 'attendance.missed-punch')?.tokens).toEqual([
      'employee-phone',
    ]);
  });

  it('sends nothing when another copy already claimed the days', async () => {
    const { alerts, sent, statements } = harness({ claimed: 0 });
    await alerts.tick();
    expect(sent).toEqual([]);
    expect(statements.every((sql) => !sql.includes('push_device'))).toBe(true);
  });

  it('skips a company whose licence refuses it, and goes on with the next', async () => {
    const { alerts, sent, warnings } = harness({ claimed: 1, refused: TENANT_A });
    await alerts.tick();
    expect(warnings).toHaveLength(1);
    expect(sent.filter((one) => one.key === 'attendance.missed-punch')).toHaveLength(1);
  });

  it('does nothing without a push transport', async () => {
    const { alerts, statements } = harness({ claimed: 1, push: false });
    await alerts.tick();
    expect(statements).toEqual([]);
  });

  it('names nobody and no date, in the phone’s language', () => {
    expect(employeeAlert('ar').title).toBe('لديك بصمة ناقصة');
    expect(employeeAlert(undefined).screen).toBe('missed-punches');
    expect(hrAlert(1, 'en').body).toBe(
      '1 clock-in or clock-out is missing. Fix them in Munaxa Work.',
    );
    expect(hrAlert(3, 'ar').body).toContain('Munaxa Work');
  });
});
