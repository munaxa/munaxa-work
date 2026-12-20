import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type { LeavePolicyView, LeaveTypeView } from '@work/leave/contracts';

import { TypeForm } from '../../../leave/setup-forms';
import { LeaveTypeTable } from '../../../leave/type-table';
import { SettingsStrip } from '../../../leave/settings-strip';
import { addUsualLeaveTypes } from '../../../leave/type-actions';
import { SidePanel } from '../../../shell/side-panel';
import { InlineAction } from '../../../shell/form-kit';
import { apiRead } from '../../../shell/api-request';
import { employmentChoices, typeChoicesFrom } from '../../../shell/choices';
import { ReadOnlyNote } from '../../../shell/form-kit';
import type { Language, Translate } from '../../../shell/locale';
import { pageContext, today, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';
import { YearlyDays } from '../../../leave/yearly-days';
import { SetDaysCard, type PickedDays } from '../../../leave/set-days-card';
import { daysLeftIn } from '../../../leave/set-days-read';
import type { Choice } from '../../../shell/form-kit';
import { LeaveShell, LeaveTop, loadLeaveTiles } from '../../../leave/leave-frame';
import { todayIn } from '../../../leave/exact';
import { companyCalendar } from '../../../organization/week-forms';
import type { OrganizationCalendarView } from '@work/organization/contracts';

export const metadata: Metadata = { title: 'Set up leave' };

/**
 * Setting up leave (C-2): types, policies, applying a policy to the company, and people's days.
 *
 * A working week and public holidays are what Leave counts working days against; they are set up on
 * the working-week screen. Without them every request is refused as covering no working day (M-1),
 * which the message after a refused request now says in words.
 */
interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/**
 * Whoever sets leave up reads the lists through their own door, so the organisation admin can
 * change types and rules without reading anybody's leave (owner decision, 6 Dec 2026).
 */
const setupLists = async (
  manages: boolean,
): Promise<{
  readonly typeItems: readonly LeaveTypeView[];
  readonly policyItems: readonly LeavePolicyView[];
}> => {
  const lists = manages ? '/leave/setup' : '/leave';
  const [types, policies] = await Promise.all([
    apiRead<{ readonly items: readonly LeaveTypeView[] }>(`${lists}/types`),
    apiRead<{ readonly items: readonly LeavePolicyView[] }>(`${lists}/policies`),
  ]);
  return { typeItems: types?.items ?? [], policyItems: policies?.items ?? [] };
};

/** Approver stand-ins, beside the heading for whoever may set them. */
const StandInsLink = ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <a
    className="inline-flex h-11 items-center rounded-xl border border-primary/40 bg-card px-4 text-sm font-semibold text-primary hover:bg-primary/5"
    href={`/leave/stand-ins?lang=${language}`}
  >
    {t('admin.standIns.open')}
  </a>
);

/** "Add the usual leave types" and "+ Add a leave type" beside the heading (approved mockup). */
const AddButtons = ({
  t,
  language,
  back,
  canAddUsual,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly canAddUsual: boolean;
}): ReactNode => (
  <>
    {canAddUsual ? (
      <InlineAction
        action={addUsualLeaveTypes}
        back={back}
        fields={{}}
        label={t('admin.leaveSetup.addUsual')}
      />
    ) : null}
    <SidePanel
      label={`+ ${t('admin.leaveSettings.addType')}`}
      title={t('admin.leaveSettings.addType')}
      variant="default"
      size="md"
      closeLabel={t('admin.confirmDelete.cancel')}
      wide
    >
      <TypeForm t={t} language={language} back={back} />
    </SidePanel>
  </>
);

/** Giving one person days, and starting a leave year: further down, opened from the cards. */
const Below = ({
  props,
  policies,
  can,
  units,
  published,
  jobs,
  picked,
}: {
  readonly props: { readonly t: Translate; readonly language: Language; readonly back: string };
  readonly policies: readonly LeavePolicyView[];
  readonly can: (permission: string) => boolean;
  readonly units: ReadonlyMap<string, string>;
  readonly published: readonly Choice[];
  readonly jobs: readonly Choice[];
  readonly picked: PickedDays | undefined;
}): ReactNode => (
  <>
    {can('leave.entitlement.manage') ? (
      <SetDaysCard {...props} types={published} jobs={jobs} picked={picked} today={today()} />
    ) : null}
    <YearlyDays {...props} policies={policies} units={units} canRun={can('leave.accrual.run')} />
  </>
);

const HeadActions = ({
  can,
  ...props
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly can: (permission: string) => boolean;
}): ReactNode => (
  <>
    {can('identity.approval-cover.manage') ? (
      <StandInsLink t={props.t} language={props.language} />
    ) : null}
    {can('leave.policy.manage') ? (
      <AddButtons
        {...props}
        canAddUsual={['leave.policy.manage', 'leave.policy.publish'].every(can)}
      />
    ) : null}
  </>
);

const SETUP_RIGHTS = ['leave.policy.manage', 'leave.policy.publish', 'leave.entitlement.manage'];

const LeaveSetupPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/leave/setup', searchParams);
  const { language, t, profile, back } = context;
  const can = (permission: string): boolean => holds(profile, permission);
  const [{ typeItems, policyItems }, jobs, calendars, picked, counts] = await Promise.all([
    setupLists(can('leave.policy.manage')),
    can('leave.entitlement.manage') ? employmentChoices(language) : Promise.resolve([]),
    calendarsFor(can('organization.calendar.read')),
    can('leave.entitlement.manage') ? pickedDays(context.parameter) : Promise.resolve(undefined),
    loadLeaveTiles(todayIn(new Date())),
  ]);
  const props = { t, language, back };
  const published = typeChoicesFrom(typeItems, language, 'published');

  return (
    <LeaveShell language={language}>
      <LeaveTop
        language={language}
        current="setup"
        profile={profile}
        flash={context.flash}
        counts={counts}
        today={counts.today}
        actions={<HeadActions {...props} can={can} />}
      />
      <div className="flex flex-col gap-6">
        {SETUP_RIGHTS.some(can) ? null : <ReadOnlyNote language={language} />}
        <SettingsStrip
          t={t}
          language={language}
          back={back}
          calendar={calendars === undefined ? undefined : { value: companyCalendar(calendars) }}
          canWeekend={can('organization.calendar.manage')}
          canSetDays={can('leave.entitlement.manage')}
          rules={policyItems}
        />
        <LeaveTypeTable
          {...props}
          types={typeItems}
          rules={policyItems}
          rights={{ manage: can('leave.policy.manage'), publish: can('leave.policy.publish') }}
        />
        <p className="text-xs text-muted-foreground">{t('admin.leaveSettings.foot')}</p>
        <Below
          props={props}
          policies={policyItems}
          can={can}
          units={new Map(typeItems.map((type) => [type.leaveTypeId, type.unit]))}
          published={published}
          jobs={jobs}
          picked={picked}
        />
      </div>
    </LeaveShell>
  );
};

export default LeaveSetupPage;

const calendarsFor = async (
  allowed: boolean,
): Promise<readonly OrganizationCalendarView[] | undefined> =>
  allowed ? apiRead<readonly OrganizationCalendarView[]>('/organization/calendars') : undefined;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The person, type and year HR chose under "Set leave days", with the days they have left now. */
const pickedDays = async (
  parameter: (name: string) => string | undefined,
): Promise<PickedDays | undefined> => {
  const employmentId = parameter('employmentId');
  const leaveTypeId = parameter('leaveTypeId');
  const onDate = parameter('onDate');
  if (!employmentId || !leaveTypeId || onDate === undefined || !DATE.test(onDate)) return undefined;
  return {
    employmentId,
    leaveTypeId,
    onDate,
    leftMinutes: await daysLeftIn(employmentId, leaveTypeId, onDate),
  };
};
