import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type { LegalEntityView, TenantSettingsView } from '@work/organization/contracts';

import { apiRead } from '../../../shell/api-request';
import { positionChoices, unitChoices, unitTypeChoices } from '../../../shell/choices';
import { ReadOnlyNote } from '../../../shell/form-kit';
import { FormPage } from '../../../shell/form-page';
import { pageContext, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';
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
 *
 * Every form is offered only to somebody whose permissions the API would accept, and every list on
 * the page is read as that person, so a step they cannot see is not shown as done or undone.
 */
interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

const SetupPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/organization/setup', searchParams);
  const { language, t, profile, back } = context;
  const [settings, unitTypes, units, entities, positions] = await Promise.all([
    apiRead<TenantSettingsView>('/organization/tenant-settings'),
    unitTypeChoices(language),
    unitChoices(language),
    apiRead<readonly LegalEntityView[]>('/organization/legal-entities'),
    positionChoices(language),
  ]);
  const can = (permission: string): boolean => holds(profile, permission);
  const anything = [
    'organization.tenant-settings.manage',
    'organization.unit-type.manage',
    'organization.unit.manage',
    'organization.legal-entity.manage',
    'organization.position.manage',
  ].some(can);

  return (
    <FormPage
      language={language}
      backHref={`/organization?lang=${language}`}
      backLabel={t('admin.org.back')}
      title={t('admin.org.setup')}
      lead={t('admin.org.setupLead')}
      flash={context.flash}
    >
      <SetupSteps
        t={t}
        done={{
          settings: settings !== undefined,
          levels: unitTypes.length > 0,
          units: units.length > 0,
          registration: (entities ?? []).length > 0,
          positions: positions.length > 0,
        }}
      />

      {!anything ? <ReadOnlyNote language={language} /> : null}
      {can('organization.tenant-settings.manage') ? (
        <SettingsForm t={t} back={back} settings={settings} />
      ) : null}
      {can('organization.unit-type.manage') ? (
        <UnitTypeForm t={t} back={back} language={language} />
      ) : null}
      {can('organization.unit.manage') ? (
        <UnitForm t={t} back={back} language={language} unitTypes={unitTypes} units={units} />
      ) : null}
      {can('organization.legal-entity.manage') ? (
        <LegalEntityForm t={t} back={back} language={language} units={units} />
      ) : null}
      {can('organization.position.manage') ? (
        <PositionForm t={t} back={back} language={language} />
      ) : null}
    </FormPage>
  );
};

export default SetupPage;
