import type { ReactNode } from 'react';
import type { BankAccountVersionView, BankAccountView } from '@work/payroll/contracts';
import { ibanInGroups } from '@work/payroll/contracts';

import type { ApiOutcome } from '../shell/api-request';
import { FormCard, TextInput } from '../shell/form-kit';
import { formatDateTime } from '../shell/format';
import type { Language, Translate } from '../shell/locale';

import { saveBankAccount } from './bank-account-actions';

/**
 * An employee's bank account for the salary transfer list (ADR-0096): the current one, the form to
 * record a new one, and the earlier ones with who recorded each. Payroll writes the account onto
 * every payment when a run is finalized, so a change counts from the next finalized run.
 */

const Version = ({
  t,
  language,
  account,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly account: BankAccountVersionView;
}): ReactNode => (
  <li className="flex flex-col gap-0.5 py-1 text-sm">
    <span dir="ltr" className="font-mono tabular-nums">
      {ibanInGroups(account.iban)}
    </span>
    <span className="text-muted-foreground">
      {account.accountHolder}
      {account.bankName === undefined ? '' : ` · ${account.bankName}`}
      {account.branchName === undefined ? '' : ` · ${account.branchName}`}
      {account.accountNumber === undefined ? '' : ` · ${account.accountNumber}`} ·{' '}
      {t('admin.bankAccount.recorded').replace(
        '{when}',
        formatDateTime(account.recordedAt, language),
      )}{' '}
      <span>{account.recordedBy}</span>
    </span>
  </li>
);

const EarlierAccounts = ({
  t,
  language,
  account,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly account: BankAccountView | undefined;
}): ReactNode =>
  account === undefined || account.earlier.length === 0 ? null : (
    <details className="text-sm">
      <summary>{t('admin.bankAccount.earlier')}</summary>
      <ul>
        {account.earlier.map((earlier) => (
          <Version key={earlier.accountVersion} t={t} language={language} account={earlier} />
        ))}
      </ul>
    </details>
  );

const AccountFields = ({
  t,
  account,
}: {
  readonly t: Translate;
  readonly account: BankAccountView | undefined;
}): ReactNode => (
  <>
    <TextInput
      name="iban"
      label={t('admin.bankAccount.iban')}
      hint={t('admin.bankAccount.ibanHint')}
      required
      dir="ltr"
      maxLength={68}
      {...(account === undefined ? {} : { defaultValue: ibanInGroups(account.iban) })}
    />
    <TextInput
      name="accountHolder"
      label={t('admin.bankAccount.holder')}
      required
      maxLength={140}
      {...(account === undefined ? {} : { defaultValue: account.accountHolder })}
    />
    <TextInput
      name="bankName"
      label={t('admin.bankAccount.bank')}
      maxLength={140}
      {...(account?.bankName === undefined ? {} : { defaultValue: account.bankName })}
    />
    <TextInput
      name="branchName"
      label={t('admin.bankAccount.branch')}
      maxLength={140}
      {...(account?.branchName === undefined ? {} : { defaultValue: account.branchName })}
    />
    <TextInput
      name="accountNumber"
      label={t('admin.bankAccount.accountNumber')}
      hint={t('admin.bankAccount.accountNumberHint')}
      dir="ltr"
      maxLength={40}
      {...(account?.accountNumber === undefined ? {} : { defaultValue: account.accountNumber })}
    />
  </>
);

export const BankAccountSection = ({
  t,
  language,
  employmentId,
  account,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly employmentId: string;
  readonly account: BankAccountView | undefined;
  readonly back: string;
}): ReactNode => (
  <FormCard
    title={t('admin.bankAccount.title')}
    description={t('admin.bankAccount.lead')}
    action={saveBankAccount}
    back={back}
    submitLabel={t('admin.bankAccount.save')}
  >
    <input type="hidden" name="employmentId" value={employmentId} />
    {account === undefined ? (
      <p className="text-sm text-muted-foreground">{t('admin.bankAccount.none')}</p>
    ) : (
      <>
        <input type="hidden" name="expectedVersion" value={String(account.accountVersion)} />
        <ul>
          <Version t={t} language={language} account={account} />
        </ul>
      </>
    )}
    <AccountFields t={t} account={account} />
    <EarlierAccounts t={t} language={language} account={account} />
  </FormCard>
);

/** The section, when the account could be read: shown for `payroll.manage`, else nothing. */
export const BankAccountSlot = ({
  t,
  language,
  employmentId,
  answer,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly employmentId: string;
  readonly answer: ApiOutcome<BankAccountView> | undefined;
  readonly back: string;
}): ReactNode =>
  answer?.kind === 'ok' || answer?.kind === 'missing' ? (
    <BankAccountSection
      t={t}
      language={language}
      employmentId={employmentId}
      account={answer.kind === 'ok' ? answer.value : undefined}
      back={back}
    />
  ) : null;
