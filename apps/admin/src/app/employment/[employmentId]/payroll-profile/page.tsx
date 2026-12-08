import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Page, PageHeader, Stack } from '@munaxa/ui';

import { nameIn } from '../../../../employment/locale';
import { loadEmployment } from '../../../../employment/record-api';
import {
  DEFAULT_PROFILE,
  PROFILE_MANAGE,
  PROFILE_READ,
  loadStatutoryProfile,
} from '../../../../payroll/statutory';
import { ProfileStatus, StatutoryForm } from '../../../../payroll/statutory-form';
import { BANK_ACCOUNT_MANAGE, loadBankAccount } from '../../../../payroll/bank-account';
import { BankAccountSlot } from '../../../../payroll/bank-account-form';
import { AccessState } from '../../../../shell/access-state';
import { FlashBanner, ReadOnlyNote } from '../../../../shell/form-kit';
import { directionOf, type Language, type Translate } from '../../../../shell/locale';
import { pageContext, type SearchParameters } from '../../../../shell/page-context';
import { holds } from '../../../../shell/session-profile';

/**
 * One job's Jordan payroll profile: residency, exemptions and the Social Security category that
 * income tax and contributions are worked out from (munaxa-work#74). Until one is saved, payroll
 * applies the default, which can only over-withhold. Below it, for whoever prepares payroll, the
 * bank account the salary is transferred to (ADR-0096).
 *
 * No `loading.tsx` here or above: this page saves (`shell/loading-boundaries.test.ts`).
 */

export const metadata: Metadata = { title: 'Payroll profile' };

interface PageProps {
  readonly params: Promise<{ readonly employmentId: string }>;
  readonly searchParams: Promise<SearchParameters>;
}

const CertificateLink = ({ href, label }: { readonly href: string; readonly label: string }) => (
  <a className="text-sm underline underline-offset-4" href={href}>
    {label}
  </a>
);

const Heading = ({
  t,
  language,
  path,
  name,
  certificate,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly path: string;
  readonly name: string;
  readonly certificate: boolean;
}): ReactNode => (
  <>
    <p className="text-sm">
      <a className="underline underline-offset-4" href={`${path}?lang=${language}`}>
        {t('admin.statutory.back')}
      </a>
    </p>
    <PageHeader
      title={t('admin.statutory.title')}
      description={name}
      actions={
        certificate ? (
          <CertificateLink
            href={`${path}/tax-certificate?lang=${language}`}
            label={t('admin.taxCertificate.title')}
          />
        ) : undefined
      }
    />
  </>
);

const PayrollProfilePage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { employmentId } = await params;
  const path = `/employment/${encodeURIComponent(employmentId)}`;
  const context = await pageContext(`${path}/payroll-profile`, searchParams);
  const { language, t } = context;
  const [employment, answer, account] = await Promise.all([
    loadEmployment(employmentId),
    loadStatutoryProfile(employmentId),
    holds(context.profile, BANK_ACCOUNT_MANAGE) ? loadBankAccount(employmentId) : undefined,
  ]);
  if (employment === undefined) notFound();

  const recorded = answer.kind === 'ok' ? answer.value : undefined;
  const readable = answer.kind === 'ok' || answer.kind === 'missing';
  const name = nameIn(employment.personName, language) ?? employment.employmentNumber;

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page>
        <Heading
          t={t}
          language={language}
          path={path}
          name={name}
          certificate={holds(context.profile, PROFILE_READ)}
        />
        <FlashBanner flash={context.flash} language={language} />
        {readable ? (
          <Stack gap={4}>
            <ProfileStatus t={t} language={language} recorded={recorded} />
            {holds(context.profile, PROFILE_MANAGE) ? (
              <StatutoryForm
                t={t}
                employmentId={employment.employmentId}
                recorded={recorded}
                profile={recorded?.profile ?? DEFAULT_PROFILE}
                back={context.back}
              />
            ) : (
              <ReadOnlyNote language={language} />
            )}
            <BankAccountSlot
              t={t}
              language={language}
              employmentId={employment.employmentId}
              answer={account}
              back={context.back}
            />
          </Stack>
        ) : (
          <AccessState
            state={answer.kind}
            language={language}
            screen={t('admin.statutory.title')}
          />
        )}
      </Page>
    </div>
  );
};

export default PayrollProfilePage;
