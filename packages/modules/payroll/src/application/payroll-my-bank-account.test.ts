import { describe, expect, it } from 'vitest';
import { uuidV7 } from '@work/kernel';

import type { BankAccountView } from '../contracts/views.js';
import { ADMIN, configured } from './payroll-scenarios.js';
import { ask, attempt, harnessFor, tryAsk } from './payroll-test-harness.js';
import { PayrollPermissions } from './payroll-permissions.js';
import type { OwnBankAccountView } from './bank-account.use-case.js';

/**
 * The bank account's branch and account number, and the employee's own read of it in the Work app
 * (owner, 28 Dec 2026).
 */

const EMPLOYEE = 'user:employee';
const JORDAN = 'JO94CBJO0010000000000131000302';

describe('my bank account', () => {
  it('keeps the branch and account number HR records, and shows me my own, read only', async () => {
    const configuration = await configured();
    const { harness } = configuration;
    const recorded = await harness.as(ADMIN, () =>
      attempt(harness, {
        commandName: 'payroll.record-bank-account',
        employmentId: configuration.employmentId,
        iban: JORDAN,
        accountHolder: 'Layla Haddad',
        bankName: 'Example Bank',
        branchName: ' Shmeisani ',
        accountNumber: '0131-000302-500',
      }),
    );

    expect(recorded.ok).toBe(true);

    const register = await harness.as(ADMIN, () =>
      ask<BankAccountView>(harness, {
        queryName: 'payroll.bank-account',
        employmentId: configuration.employmentId,
      }),
    );

    expect(register.branchName).toBe('Shmeisani');
    expect(register.accountNumber).toBe('0131-000302-500');

    harness.actingAsEmployment(configuration.employmentId);
    const mine = await harness.as(EMPLOYEE, () =>
      ask<OwnBankAccountView>(harness, { queryName: 'payroll.my-bank-account' }),
    );

    expect(mine).toEqual({
      recorded: true,
      iban: JORDAN,
      accountHolder: 'Layla Haddad',
      bankName: 'Example Bank',
      branchName: 'Shmeisani',
      accountNumber: '0131-000302-500',
    });
  });

  it("answers not recorded for someone else's employment or none", async () => {
    const configuration = await configured();
    const { harness } = configuration;

    harness.actingAsEmployment(uuidV7());
    const other = await harness.as(EMPLOYEE, () =>
      ask<OwnBankAccountView>(harness, { queryName: 'payroll.my-bank-account' }),
    );

    expect(other).toEqual({ recorded: false });
  });

  it('refuses an account number or branch a spreadsheet could misread', async () => {
    const configuration = await configured();
    const { harness } = configuration;
    const attemptWith = (extra: Record<string, string>) =>
      harness.as(ADMIN, () =>
        attempt(harness, {
          commandName: 'payroll.record-bank-account',
          employmentId: configuration.employmentId,
          iban: JORDAN,
          accountHolder: 'Layla Haddad',
          ...extra,
        }),
      );

    expect((await attemptWith({ accountNumber: '=1+1' })).ok).toBe(false);
    expect((await attemptWith({ branchName: '@branch' })).ok).toBe(false);
  });

  it('needs payroll.read-own', async () => {
    const ownOnly = harnessFor({ permissions: [PayrollPermissions.readOwn] });
    const none = harnessFor({ permissions: [PayrollPermissions.readResult] });

    ownOnly.actingAsEmployment(uuidV7());
    none.actingAsEmployment(uuidV7());

    expect(
      (await ownOnly.as(EMPLOYEE, () => tryAsk(ownOnly, { queryName: 'payroll.my-bank-account' })))
        .ok,
    ).toBe(true);
    expect(
      (await none.as(EMPLOYEE, () => tryAsk(none, { queryName: 'payroll.my-bank-account' }))).ok,
    ).toBe(false);
  });
});
