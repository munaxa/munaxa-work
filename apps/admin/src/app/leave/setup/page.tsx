import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type { LeavePolicyView, LeaveTypeView } from '@work/leave/contracts';

import {
  EntitlementForm,
  PoliciesList,
  PolicyForm,
  TypeForm,
  TypesList,
} from '../../../leave/setup-forms';
import { apiRead } from '../../../shell/api-request';
import { employmentChoices, typeChoicesFrom } from '../../../shell/choices';
import { FlashBanner, ReadOnlyNote } from '../../../shell/form-kit';
import { directionOf, type Language, type Translate } from '../../../shell/locale';
import { pageContext, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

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

const SetupHeader = ({
  t,
  language,
  canSeeStandIns,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly canSeeStandIns: boolean;
}): ReactNode => (
  <header className="flex flex-col gap-1">
    <a className="text-sm underline underline-offset-4" href={`/leave?lang=${language}`}>
      {t('admin.leaveSetup.back')}
    </a>
    <h1 className="text-2xl font-semibold">{t('admin.leaveSetup.title')}</h1>
    <p className="text-sm text-muted-foreground">{t('admin.leaveSetup.lead')}</p>
    {canSeeStandIns ? (
      <a
        className="text-sm text-primary underline underline-offset-4"
        href={`/leave/stand-ins?lang=${language}`}
      >
        {t('admin.standIns.open')}
      </a>
    ) : null}
  </header>
);

const LeaveSetupPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/leave/setup', searchParams);
  const { language, t, profile, back } = context;
  const can = (permission: string): boolean => holds(profile, permission);
  const [{ typeItems, policyItems }, jobs] = await Promise.all([
    setupLists(can('leave.policy.manage')),
    can('leave.entitlement.manage') ? employmentChoices(language) : Promise.resolve([]),
  ]);
  const props = { t, language, back };
  const published = typeChoicesFrom(typeItems, language, 'published');
  const units = new Map(typeItems.map((type) => [type.leaveTypeId, type.unit]));
  const anything = ['leave.policy.manage', 'leave.policy.publish', 'leave.entitlement.manage'].some(
    can,
  );

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex max-w-3xl flex-col gap-6 p-8"
    >
      <SetupHeader
        t={t}
        language={language}
        canSeeStandIns={can('identity.approval-cover.manage')}
      />

      <FlashBanner flash={context.flash} language={language} />
      {!anything ? <ReadOnlyNote language={language} /> : null}

      <TypesList
        {...props}
        types={typeItems}
        canPublish={can('leave.policy.publish')}
        canAddUsual={['leave.policy.manage', 'leave.policy.publish'].every(can)}
        canChange={can('leave.policy.manage')}
        policies={policyItems}
      />
      {can('leave.policy.manage') ? <TypeForm {...props} /> : null}

      <PoliciesList
        {...props}
        policies={policyItems}
        canPublish={can('leave.policy.publish')}
        canAssign={can('leave.policy.manage')}
        canChange={can('leave.policy.manage')}
        units={units}
      />
      {can('leave.policy.manage') ? <PolicyForm {...props} types={published} /> : null}

      {can('leave.entitlement.manage') ? (
        <EntitlementForm {...props} types={published} jobs={jobs} />
      ) : null}
    </div>
  );
};

export default LeaveSetupPage;
