import { Alert, Page, Section } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { apiGet, signInUrl, type ApiOutcome } from '../shell/api';
import { AccessState, type AccessProblem } from '../shell/access-state';
import { BASE_PATH } from '../shell/base-path';
import {
  directionOf,
  isLanguage,
  named,
  translator,
  type Language,
  type Translate,
} from '../shell/locale';
import { PortalHeader } from '../shell/portal-header';
import { Balances } from '../leave/balances';
import { ClaimSections } from '../claims/claim-sections';
import { RequestForm } from '../leave/request-form';
import { Requests } from '../leave/requests';
import { Payslips } from '../payroll/payslips';
import type { OwnPayslipSummary } from '../payroll/views';
import type {
  LeaveBalanceView,
  LeaveRequestView,
  LeaveTypeView,
  MyProfile,
  Paged,
} from '../leave/views';

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const problemOf = (outcome: ApiOutcome<unknown>): AccessProblem | undefined => {
  switch (outcome.kind) {
    case 'ok':
      return undefined;
    case 'unauthenticated':
    case 'no-membership':
    case 'forbidden':
      return outcome.kind;
    default:
      return 'unavailable';
  }
};

const itemsOf = <TItem,>(outcome: ApiOutcome<Paged<TItem>>): readonly TItem[] =>
  outcome.kind === 'ok' ? outcome.value.items : [];

const NOTICES = new Set(['sent', 'approved', 'withdrawn', 'claimSent', 'claimWithdrawn']);

/** What the reader was told after a write: what happened, or why it did not. */
/**
 * A reason from the address bar, shown only when it is one of our own catalogue keys. Anything
 * else is dropped, so a crafted link cannot put its own words inside a trusted alert.
 */
const knownReason = (reason: string | undefined, t: Translate): string => {
  if (reason === undefined || !/^[a-z]+(\.[a-z_]+)+$/.test(reason)) return '';
  const text = t(reason);

  // The refusal's values (a date, a field) do not travel back through the address bar, so a
  // placeholder left in the sentence is named in words instead of shown as "{onDate}".
  return text === reason ? '' : text.replace(/\{[a-zA-Z]+\}/g, t('mine.oneOfThoseDays'));
};

const Notice = ({
  notice,
  reason,
  t,
}: {
  readonly notice: string | undefined;
  readonly reason: string | undefined;
  readonly t: ReturnType<typeof translator>;
}): ReactNode => {
  if (notice !== undefined && NOTICES.has(notice)) {
    return <Alert tone="success" title={t(`mine.notices.${notice}`)} />;
  }
  if (notice === 'failed') {
    return <Alert tone="danger" title={t('mine.failed', { reason: knownReason(reason, t) })} />;
  }
  return null;
};

/**
 * The employee's home: who they are here, their balances, asking for leave, their requests, and
 * their finalized payslips (hidden for a role without `payroll.read-own`).
 *
 * Everything on it is the reader's own, because every read below is a self-service route that
 * resolves "own" from the session on the server. The page cannot be pointed at somebody else.
 */
const HomePage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = translator(language);
  const profile = await apiGet<MyProfile>('/me/leave/profile');
  const problem =
    problemOf(profile) ??
    (profile.kind === 'ok' && profile.value.employment === undefined ? 'not-linked' : undefined);

  return (
    <main lang={language} dir={directionOf(language)} className="mx-auto max-w-4xl p-4 sm:p-8">
      <Page gap={6}>
        <PortalHeader
          t={t}
          language={language}
          basePath={BASE_PATH}
          signedIn={profile.kind !== 'unauthenticated'}
        />
        {problem === undefined && profile.kind === 'ok' ? (
          <Signedin profile={profile.value} language={language} parameters={parameters} />
        ) : (
          <AccessState
            problem={problem ?? 'unavailable'}
            t={t}
            signInUrl={signInUrl()}
            returnTo={`${BASE_PATH}/?lang=${language}`}
          />
        )}
      </Page>
    </main>
  );
};

const Signedin = async ({
  profile,
  language,
  parameters,
}: {
  readonly profile: MyProfile;
  readonly language: Language;
  readonly parameters: Record<string, string | string[] | undefined>;
}): Promise<ReactNode> => {
  const t = translator(language);
  const [balances, types, requests] = await Promise.all([
    apiGet<Paged<LeaveBalanceView>>('/me/leave/balances'),
    apiGet<Paged<LeaveTypeView>>('/me/leave/types'),
    apiGet<Paged<LeaveRequestView>>('/me/leave/requests?size=50'),
  ]);
  const name = named(profile.employment?.name, language);
  const managerName = named(profile.manager?.name, language);

  return (
    <>
      <Section
        title={name === undefined ? t('portal.greetingAnonymous') : t('portal.greeting', { name })}
        description={
          profile.employment?.employmentNumber === undefined
            ? undefined
            : t('portal.employmentNumber', { number: profile.employment.employmentNumber })
        }
      >
        <p className="text-sm opacity-80">
          {managerName === undefined
            ? t('portal.noManager')
            : t('portal.manager', { name: managerName })}
        </p>
      </Section>
      <QuickTiles t={t} language={language} manager={profile.directReports > 0} />
      <Notice notice={single(parameters['notice'])} reason={single(parameters['reason'])} t={t} />
      <Section title={t('mine.balances')}>
        <Balances balances={itemsOf(balances)} types={itemsOf(types)} t={t} language={language} />
      </Section>
      <div id="new-request" className="scroll-mt-4">
        <Section title={t('mine.newRequest')}>
          <RequestForm types={itemsOf(types)} t={t} language={language} />
        </Section>
      </div>
      <div id="my-requests" className="scroll-mt-4">
        <Section title={t('mine.requests')}>
          <Requests requests={itemsOf(requests)} types={itemsOf(types)} t={t} language={language} />
        </Section>
      </div>
      <ClaimSections t={t} language={language} />
      <MyPayslips t={t} language={language} />
    </>
  );
};

/**
 * The things an employee opens most, large enough for a thumb on a phone (redesign step 6 of 6).
 * Each is a link to a place on this page or to the team portal; none acts on its own.
 */
const QuickTiles = ({
  t,
  language,
  manager,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly manager: boolean;
}): ReactNode => {
  const tiles = [
    { key: 'request', href: `#new-request` },
    { key: 'requests', href: `#my-requests` },
    { key: 'overtime', href: `#overtime` },
    { key: 'reimbursement', href: `#reimbursement` },
    ...(manager ? [{ key: 'team', href: `/team/?lang=${language}` }] : []),
  ];
  return (
    <nav aria-label={t('portal.quick.label')}>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map((tile) => (
          <li key={tile.key}>
            <a
              href={tile.href}
              className="flex min-h-16 items-center rounded-2xl border border-border bg-card px-4 py-3 text-sm font-semibold text-foreground shadow-sm hover:border-primary hover:text-primary"
            >
              {t(`portal.quick.${tile.key}`)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
};

/** The reader's payslips. Hidden for a role without `payroll.read-own`, rather than an error. */
const MyPayslips = async ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
}): Promise<ReactNode> => {
  const payslips = await apiGet<{ readonly items: readonly OwnPayslipSummary[] }>(
    '/me/payroll/payslips',
  );

  if (payslips.kind === 'forbidden') return null;
  return (
    <Section title={t('payslips.heading')}>
      <Payslips
        payslips={payslips.kind === 'ok' ? payslips.value.items : []}
        t={t}
        language={language}
      />
    </Section>
  );
};

export default HomePage;
