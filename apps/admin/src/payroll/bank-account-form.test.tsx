import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { translator } from '../shell/locale';

import { BankAccountSection, BankAccountSlot } from './bank-account-form';

/** The bank account on the payroll profile (ADR-0096). */

const EMPLOYMENT = '0190a000-0000-7000-8000-00000000e001';
const en = translator('en');
const account = {
  employmentId: EMPLOYMENT,
  accountVersion: 2,
  iban: 'JO94CBJO0010000000000131000302',
  accountHolder: 'Layla Haddad',
  bankName: 'Example Bank',
  recordedAt: '2026-12-08T10:00:00.000Z',
  recordedBy: 'user:hr',
  earlier: [
    {
      accountVersion: 1,
      iban: 'GB82WEST12345698765432',
      accountHolder: 'Layla Haddad',
      recordedAt: '2026-11-01T10:00:00.000Z',
      recordedBy: 'user:hr',
    },
  ],
};

describe('bank account section', () => {
  it('shows the account in groups of four, sends back the version, and keeps earlier ones', () => {
    const html = renderToStaticMarkup(
      <BankAccountSection
        t={en}
        language="en"
        employmentId={EMPLOYMENT}
        account={account}
        back="/x"
      />,
    );
    expect(html).toContain('JO94 CBJO 0010 0000 0000 0131 0003 02');
    expect(html).toContain('name="expectedVersion" value="2"');
    expect(html).toContain('GB82 WEST 1234 5698 7654 32');
  });

  it('says none is recorded, and shows nothing when the account could not be read', () => {
    const none = renderToStaticMarkup(
      <BankAccountSlot
        t={en}
        language="en"
        employmentId={EMPLOYMENT}
        answer={{ kind: 'missing' }}
        back="/x"
      />,
    );
    expect(none).toContain(en('admin.bankAccount.none'));
    expect(none).not.toContain('expectedVersion');
    const refused = renderToStaticMarkup(
      <BankAccountSlot
        t={en}
        language="en"
        employmentId={EMPLOYMENT}
        answer={{ kind: 'forbidden' }}
        back="/x"
      />,
    );
    expect(refused).toBe('');
  });
});
