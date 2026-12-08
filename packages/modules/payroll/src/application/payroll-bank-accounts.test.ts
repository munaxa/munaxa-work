import { describe, expect, it } from 'vitest';
import { uuidV7 } from '@work/kernel';

import type { BankAccountView, PaymentInstructionView } from '../contracts/views.js';
import { ADMIN, APPROVER, calculated, configured } from './payroll-scenarios.js';
import { ask, attempt, harnessFor, send } from './payroll-test-harness.js';
import { PayrollPermissions } from './payroll-permissions.js';

/** Employees' bank accounts and the bank transfer list (ADR-0096, 8 Dec 2026). */

const JORDAN = 'JO94CBJO0010000000000131000302';
const OTHER = 'GB82WEST12345698765432';

type Configuration = Awaited<ReturnType<typeof configured>>;

const record = (configuration: Configuration, iban: string, expectedVersion?: number) =>
  configuration.harness.as(ADMIN, () =>
    attempt(configuration.harness, {
      commandName: 'payroll.record-bank-account',
      employmentId: configuration.employmentId,
      iban,
      accountHolder: '  Layla Haddad ',
      bankName: 'Example Bank',
      ...(expectedVersion === undefined ? {} : { expectedVersion }),
    }),
  );

const paymentsOf = async (configuration: Configuration, payrollRunId: string) => {
  const { harness } = configuration;
  await harness.as(APPROVER, () => send(harness, { commandName: 'payroll.approve', payrollRunId }));
  await harness.as(ADMIN, () => send(harness, { commandName: 'payroll.finalize', payrollRunId }));
  const page = await harness.as(APPROVER, () =>
    ask<{ items: readonly PaymentInstructionView[] }>(harness, {
      queryName: 'payroll.payment-instructions',
      payrollRunId,
    }),
  );
  return page.items;
};

const nextPeriod = (configuration: Configuration): Promise<string> =>
  configuration.harness.as(ADMIN, async () => {
    const period = await send<{ payrollPeriodId: string }>(configuration.harness, {
      commandName: 'payroll.open-period',
      payrollGroupId: configuration.payrollGroupId,
      code: '2026-07',
      periodStart: '2026-07-01',
      periodEnd: '2026-07-31',
      paymentDate: '2026-07-31',
    });
    await send(configuration.harness, {
      commandName: 'payroll.move-period',
      payrollPeriodId: period.payrollPeriodId,
      status: 'open',
      expectedVersion: 1,
    });
    return period.payrollPeriodId;
  });

describe('bank accounts for the salary transfer list', () => {
  it('records a checked IBAN as a new version each time, refusing a stale one', async () => {
    const configuration = await configured();
    expect((await record(configuration, 'jo94 cbjo 0010 0000 0000 0131 0003 02')).ok).toBe(true);
    expect(JSON.stringify(await record(configuration, OTHER))).toContain('concurrent_modification');
    expect((await record(configuration, OTHER, 1)).ok).toBe(true);

    const view = await configuration.harness.as(ADMIN, () =>
      ask<BankAccountView>(configuration.harness, {
        queryName: 'payroll.bank-account',
        employmentId: configuration.employmentId,
      }),
    );
    expect(view.iban).toBe(OTHER);
    expect(view.accountHolder).toBe('Layla Haddad');
    expect(view.accountVersion).toBe(2);
    expect(view.earlier.map((one) => one.iban)).toEqual([JORDAN]);
  });

  it('refuses an IBAN whose check digits or Jordan length are wrong', async () => {
    const configuration = await configured();
    const wrong = await record(configuration, 'JO95CBJO0010000000000131000302');
    expect(JSON.stringify(wrong)).toContain('iban_check_digits');
    const short = await record(configuration, 'JO94CBJO001000000000013100030');
    expect(JSON.stringify(short)).toContain('iban_jordan_length');
  });

  it('refuses a holder or bank name with hidden characters or a formula start', async () => {
    const configuration = await configured();
    const named = (accountHolder: string, bankName?: string) =>
      configuration.harness.as(ADMIN, () =>
        attempt(configuration.harness, {
          commandName: 'payroll.record-bank-account',
          employmentId: configuration.employmentId,
          iban: JORDAN,
          accountHolder,
          ...(bankName === undefined ? {} : { bankName }),
        }),
      );
    for (const holder of [
      'Layla\u202EHaddad',
      'Layla\u200BHaddad',
      'Layla\u0085',
      '=HYPERLINK(1)',
    ]) {
      const refused = await named(holder);
      expect(refused.ok).toBe(false);
    }
    expect(JSON.stringify(await named('Layla Haddad', '@bank'))).toContain('name_formula');
    expect(JSON.stringify(await named('Layla\u2066Haddad'))).toContain('name_characters');
    expect((await named('ليلى حداد')).ok).toBe(true);
  });

  it('is payroll.manage only', async () => {
    const harness = harnessFor({
      permissions: [PayrollPermissions.read, PayrollPermissions.payment],
    });
    const refused = await harness.as(ADMIN, () =>
      attempt(harness, {
        commandName: 'payroll.record-bank-account',
        employmentId: uuidV7(),
        iban: JORDAN,
        accountHolder: 'Layla Haddad',
      }),
    );
    expect(refused.ok).toBe(false);
  });

  it('puts the account on the payment at finalize and flags a change since the last paid run', async () => {
    const configuration = await configured();
    const june = await calculated(configuration);
    const [unpaid] = await paymentsOf(configuration, june.payrollRunId);
    expect(unpaid?.payeeAccountRef).toBeUndefined();
    expect(unpaid?.payeeAccountSincePrevious).toBe('first');

    await record(configuration, JORDAN);
    const july = await calculated({
      ...configuration,
      payrollPeriodId: await nextPeriod(configuration),
    });
    const [paid] = await paymentsOf(configuration, july.payrollRunId);
    expect(paid?.payeeAccountRef).toBe(JORDAN);
    expect(paid?.payeeAccountHolder).toBe('Layla Haddad');
    expect(paid?.payeeAccountSincePrevious).toBe('changed');
    expect(paid?.payeeAccountRecordedBy).toBe(ADMIN);
    expect(paid?.payeeAccountRecordedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/u);
  });
});
