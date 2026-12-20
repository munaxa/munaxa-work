import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type {
  LegalEntityView,
  OrganizationCalendarView,
  TenantSettingsView,
} from '@work/organization/contracts';

import { apiRead } from '../../../shell/api-request';
import {
  positionChoices,
  registrationOptions,
  unitChoices,
  unitTypeChoices,
} from '../../../shell/choices';
import { ReadOnlyNote } from '../../../shell/form-kit';
import { FormPage } from '../../../shell/form-page';
import { pageContext, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';
import type { Language } from '../../../shell/locale';
import { CompanyWeek, companyCalendar, type Holiday } from '../../../organization/week-forms';
import {
  LegalEntityForm,
  PositionForm,
  SettingsForm,
  SetupSteps,
  UnitForm,
  UnitTypeForm,
} from '../../../organization/setup-forms';

export const metadata: Metadata = { title: 'Set up the company' };

/**
 * Setting up a company (C-2): the steps a new customer takes before adding staff, in order, each
 * with its form and a tick once the API holds what it asks for.
 *
 * 1. The company's defaults (language, calendar, time zone).
 * 2. The levels of its hierarchy (Company, Branch, Department…).
 * 3. Its units, each placed under its parent.
 * 4. Its legal registration (country, registration number, payroll currency).
 * 5. Its positions (Driver, Operations manager…).
 * 6. Its working week and public holidays, which leave is counted against.
 *
 * Every form is offered only to somebody whose permissions the API would accept, and every list on
 * the page is read as that person, so a step they cannot see is not shown as done or undone.
 */
interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/** Leave's working-calendar read is bounded at about a year; this asks for the next 400 days. */
const HORIZON_DAYS = 399;
const MILLISECONDS_PER_DAY = 86_400_000;

const upcomingHolidays = async (): Promise<readonly Holiday[]> => {
  const from = new Date().toISOString().slice(0, 10);
  const to = new Date(Date.now() + HORIZON_DAYS * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
  const view = await apiRead<{ readonly days?: readonly (Holiday & { readonly kind: string })[] }>(
    `/organization/working-calendar?from=${from}&to=${to}`,
  );
  return (view?.days ?? []).filter((day) => day.kind === 'holiday');
};

const MANAGE = [
  'organization.tenant-settings.manage',
  'organization.unit-type.manage',
  'organization.unit.manage',
  'organization.legal-entity.manage',
  'organization.position.manage',
  'organization.calendar.manage',
] as const;

const loadSetup = async (language: Language) => {
  const [settings, unitTypes, units, entities, positions, calendars, holidays] = await Promise.all([
    apiRead<TenantSettingsView>('/organization/tenant-settings'),
    unitTypeChoices(language),
    unitChoices(language),
    apiRead<readonly LegalEntityView[]>('/organization/legal-entities'),
    positionChoices(language),
    apiRead<readonly OrganizationCalendarView[]>('/organization/calendars'),
    upcomingHolidays(),
  ]);
  const registration = await registrationOptions(language);
  const calendar = companyCalendar(calendars);
  return {
    settings,
    unitTypes,
    units,
    registration,
    positions,
    calendar,
    holidays,
    done: {
      settings: settings !== undefined,
      levels: unitTypes.length > 0,
      units: units.length > 0,
      registration: (entities ?? []).length > 0,
      positions: positions.length > 0,
      week: calendar !== undefined,
    },
  };
};

const SetupPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/organization/setup', searchParams);
  const { language, t, profile, back } = context;
  const setup = await loadSetup(language);
  const can = (permission: string): boolean => holds(profile, permission);

  return (
    <FormPage
      language={language}
      backHref={`/organization?lang=${language}`}
      backLabel={t('admin.org.back')}
      title={t('admin.org.setup')}
      lead={t('admin.org.setupLead')}
      flash={context.flash}
    >
      <SetupSteps t={t} done={setup.done} />

      {MANAGE.some(can) ? null : <ReadOnlyNote language={language} />}
      {can('organization.tenant-settings.manage') ? (
        <SettingsForm t={t} back={back} settings={setup.settings} />
      ) : null}
      {can('organization.unit-type.manage') ? (
        <UnitTypeForm t={t} back={back} language={language} />
      ) : null}
      {can('organization.unit.manage') ? (
        <UnitForm
          t={t}
          back={back}
          language={language}
          unitTypes={setup.unitTypes}
          units={setup.units}
        />
      ) : null}
      {can('organization.legal-entity.manage') ? (
        <LegalEntityForm t={t} back={back} language={language} options={setup.registration} />
      ) : null}
      {can('organization.position.manage') ? (
        <PositionForm t={t} back={back} language={language} />
      ) : null}
      {can('organization.calendar.manage') ? (
        <CompanyWeek
          t={t}
          back={back}
          language={language}
          calendar={setup.calendar}
          holidays={setup.holidays}
          timeZone={setup.settings?.timeZone ?? 'Asia/Amman'}
        />
      ) : null}
    </FormPage>
  );
};

export default SetupPage;
