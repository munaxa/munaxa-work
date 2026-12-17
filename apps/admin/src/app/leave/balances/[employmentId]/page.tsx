import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type { LeaveBalanceView } from '@work/leave/contracts';
import { EmptyState, Page, PageHeader, Stack } from '@munaxa/ui';

import { loadStanding, standingAnsweredNothing } from '../../../../leave/api';
import { directionOf, isLanguage, leaveTranslator, type Language } from '../../../../leave/locale';
import { todayIn } from '../../../../leave/exact';
import {
  BalancesSection,
  ProjectionSection,
  StandingIdentity,
  TypeChooser,
} from '../../../../leave/standing';
import { namesOf } from '../../../../leave/frame';
import {
  AdjustmentsSection,
  EntitlementsSection,
  LedgerSection,
} from '../../../../leave/movements';
import { RequestsSection } from '../../../../leave/register';

import { actorJobs } from '../../../../shell/actors';
import { jobLookup, jobPeople, type JobPerson } from '../../../../shell/choices';
import { apiRead } from '../../../../shell/api-request';
import { FlashBanner } from '../../../../shell/form-kit';
import { pageContext } from '../../../../shell/page-context';
import { holds } from '../../../../shell/session-profile';
import { PersonalDays, type PersonalDaysView } from '../../../../leave/personal-days';
import { AdvanceLeave, type AdvanceView } from '../../../../leave/advance-leave';
import { setDaysHref } from '../../../../leave/set-days-card';
/**
 * One employment's leave standing — the screen that answers "why is this balance that number".
 *
 * The ledger below carries `balanceBeforeMinutes` and `balanceAfterMinutes` on every entry, so a
 * disputed figure is walked movement by movement without this page adding a single number. That is
 * the whole point of the route: until it existed the product could show a balance and never the
 * arithmetic behind it.
 *
 * **A leave type is chosen, never picked on the reader's behalf.** The projection is keyed on one
 * leave type, and choosing one silently would be the `runs[0]` defect in another module. Without a
 * choice the page shows every balance this employment holds and says plainly that a projection
 * needs a type; with one it narrows the balances, the ledger, the entitlements, the adjustments and
 * the requests to that type and adds the projection.
 *
 * **There is no `notFound` here, deliberately.** Leave cannot say whether an employment exists —
 * that is Employment's question, and this page asks Employment only for a name. An employment Leave
 * holds nothing for gets empty sections saying Leave holds nothing, which is true, rather than a
 * 404 claiming the employment is not real.
 */

export const metadata: Metadata = { title: 'Leave standing' };

interface PageProps {
  readonly params: Promise<{ readonly employmentId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const BackToLeave = ({
  t,
  language,
}: {
  readonly t: (key: string) => string;
  readonly language: Language;
}): ReactNode => (
  <a
    href={`/leave?lang=${language}`}
    className="text-xs text-muted-foreground underline underline-offset-4"
  >
    {t('leave.label.backToLeave')}
  </a>
);

/** The six regions of the standing, apart from the route so the route stays a route. */
const StandingSections = ({
  t,
  language,
  standing,
  names,
  actors,
}: {
  readonly t: ReturnType<typeof leaveTranslator>;
  readonly language: Language;
  readonly standing: Awaited<ReturnType<typeof loadStanding>>;
  readonly names: ReadonlyMap<string, string>;
  readonly actors: ReadonlyMap<string, JobPerson>;
}): ReactNode => (
  <Stack gap={8}>
    <BalancesSection t={t} language={language} balances={standing.balances} names={names} />
    <ProjectionSection t={t} projection={standing.projection} />
    <LedgerSection t={t} language={language} ledger={standing.ledger} />
    <EntitlementsSection t={t} entitlements={standing.entitlements} names={names} />
    <AdjustmentsSection
      t={t}
      language={language}
      adjustments={standing.adjustments}
      names={names}
      actors={actors}
    />
    <RequestsSection t={t} language={language} requests={standing.requests} typeNames={names} />
  </Stack>
);

/** Who adjusted these balances, named once for the page. */
const adjustersOf = async (
  standing: Awaited<ReturnType<typeof loadStanding>>,
  language: Language,
): Promise<ReadonlyMap<string, JobPerson>> => {
  const adjusters = (standing.adjustments?.items ?? []).map((one) => one.adjustedBy);
  return adjusters.length === 0
    ? new Map<string, JobPerson>()
    : actorJobs(adjusters, jobLookup(await jobPeople(language)), language);
};

/** "Set leave days" for this person and type, on the Leave settings card (owner, 17 Dec 2026). */
const SetDaysButton = ({
  language,
  employmentId,
  leaveTypeId,
  context,
}: {
  readonly language: Language;
  readonly employmentId: string;
  readonly leaveTypeId: string | undefined;
  readonly context: Awaited<ReturnType<typeof pageContext>>;
}): ReactNode =>
  holds(context.profile, 'leave.entitlement.manage') ? (
    <div className="flex justify-end">
      <a
        href={setDaysHref(language, employmentId, leaveTypeId)}
        className="inline-flex h-9 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium hover:bg-muted"
      >
        {context.t('admin.leaveStanding.setDays')}
      </a>
    </div>
  ) : null;

/** Leave given in advance and personal days: what HR changes by hand. */
const HrChanges = ({
  employmentId,
  context,
  advances,
  personal,
  names,
  types,
}: {
  readonly employmentId: string;
  readonly context: Awaited<ReturnType<typeof pageContext>>;
  readonly advances: readonly AdvanceView[];
  readonly personal: readonly PersonalDaysView[];
  readonly names: ReadonlyMap<string, string>;
  readonly types: Parameters<typeof AdvanceLeave>[0]['types'];
}): ReactNode => (
  <>
    <AdvanceLeave
      t={context.t}
      back={context.back}
      employmentId={employmentId}
      advances={advances}
      types={types}
      names={names}
      canChange={holds(context.profile, 'leave.adjust')}
    />
    {holds(context.profile, 'leave.adjust') ? (
      <PersonalDays
        t={context.t}
        back={context.back}
        employmentId={employmentId}
        rows={personal}
        types={types}
        names={names}
      />
    ) : null}
  </>
);

/** The employment's standing, once something answered: who, which type, advances, sections. */
const StandingBody = ({
  t,
  language,
  standing,
  employmentId,
  leaveTypeId,
  context,
  advances,
  personal,
  balances,
  names,
  actors,
}: {
  readonly t: ReturnType<typeof leaveTranslator>;
  readonly language: Language;
  readonly standing: Awaited<ReturnType<typeof loadStanding>>;
  readonly employmentId: string;
  readonly leaveTypeId: string | undefined;
  readonly context: Awaited<ReturnType<typeof pageContext>>;
  readonly advances: readonly AdvanceView[];
  readonly personal: readonly PersonalDaysView[];
  readonly balances: readonly LeaveBalanceView[];
  readonly names: ReadonlyMap<string, string>;
  readonly actors: ReadonlyMap<string, JobPerson>;
}): ReactNode => (
  <>
    <StandingIdentity t={t} language={language} standing={standing} employmentId={employmentId} />

    <SetDaysButton {...{ language, employmentId, leaveTypeId, context }} />

    <TypeChooser
      t={t}
      language={language}
      types={standing.types}
      balances={balances}
      employmentId={employmentId}
      selected={leaveTypeId}
      today={todayIn(new Date())}
    />

    <FlashBanner flash={context.flash} language={language} />
    <HrChanges
      {...{ employmentId, context, advances, personal, names }}
      types={standing.types ?? []}
    />

    <StandingSections t={t} language={language} standing={standing} names={names} actors={actors} />
  </>
);

const itemsIn = <T,>(page: { readonly items: readonly T[] } | undefined): readonly T[] =>
  page?.items ?? [];

/** The type cards show each type's days left, also while the page is narrowed to one type. */
const everyBalanceOf = async (
  employmentId: string,
  leaveTypeId: string | undefined,
): Promise<readonly LeaveBalanceView[] | undefined> => {
  if (leaveTypeId === undefined) return undefined;
  const page = await apiRead<{ readonly items: readonly LeaveBalanceView[] }>(
    `/leave/balances?employmentId=${encodeURIComponent(employmentId)}&page=1&size=50`,
  );
  return page?.items;
};

/** Everything the page shows about one employment, read at once. */
const loadAll = async (employmentId: string, leaveTypeId: string | undefined) => {
  const [standing, advances, personal, everyBalance] = await Promise.all([
    loadStanding(employmentId, {
      ...(leaveTypeId === undefined ? {} : { leaveTypeId }),
      onDate: todayIn(new Date()),
    }),
    apiRead<{ readonly items: readonly AdvanceView[] }>(
      `/leave/advances?employmentId=${encodeURIComponent(employmentId)}`,
    ),
    apiRead<{ readonly items: readonly PersonalDaysView[] }>(
      `/leave/personal-days?employmentId=${encodeURIComponent(employmentId)}`,
    ),
    everyBalanceOf(employmentId, leaveTypeId),
  ]);
  return {
    standing,
    advances: itemsIn(advances),
    personal: itemsIn(personal),
    balances: everyBalance ?? itemsIn(standing.balances),
  };
};

const LeaveStandingPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { employmentId } = await params;
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const leaveTypeId = single(parameters['leaveTypeId']);
  const t = leaveTranslator(language);

  const context = await pageContext(
    `/leave/balances/${encodeURIComponent(employmentId)}`,
    searchParams,
  );
  const { standing, advances, personal, balances } = await loadAll(employmentId, leaveTypeId);
  const names = namesOf(standing.types, language);
  const actors = await adjustersOf(standing, language);

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader
          above={<BackToLeave t={t} language={language} />}
          title={t('leave.label.standing')}
          description={t('leave.label.standingLead')}
        />

        {standingAnsweredNothing(standing) ? (
          <EmptyState
            title={t('leave.label.nothingReadable')}
            description={t('leave.notice.unauthenticated')}
          />
        ) : (
          <StandingBody
            t={t}
            language={language}
            standing={standing}
            employmentId={employmentId}
            leaveTypeId={leaveTypeId}
            context={context}
            advances={advances}
            personal={personal}
            balances={balances}
            names={names}
            actors={actors}
          />
        )}
      </Page>
    </div>
  );
};

export default LeaveStandingPage;
