import type { ReactNode } from 'react';

import { OrgChart, StructureFigures } from '../../organization/chart';
import { directionOf } from '../../organization/locale';
import { SettingsSection } from '../../organization/sections';
import {
  LegalEntityForm,
  PositionForm,
  SettingsForm,
  UnitForm,
  UnitTypeForm,
} from '../../organization/setup-forms';
import { registrationOptionsOf } from '../../shell/choices';
import { loadStructure, type CompanyStructure } from '../../organization/structure-data';
import {
  DepartmentsList,
  EntitiesList,
  LevelsList,
  PositionsList,
  STRUCTURE_VIEWS,
  StructureMenu,
  type StructureView,
} from '../../organization/structure-lists';
import { UnitPanel } from '../../organization/structure-panel';
import { loadCompanyTime } from '../../organization/time-data';
import { HolidaysCard, WorkingWeekForm } from '../../organization/week-forms';
import { WorkSitesSection } from '../../attendance/work-sites-section';
import { FlashBanner } from '../../shell/form-kit';
import type { Language, Translate } from '../../shell/locale';
import { BUTTON_PRIMARY, PageHeading } from '../../shell/page-tabs';
import { pageContext, type SearchParameters } from '../../shell/page-context';
import { translator as organizationTranslator } from '../../organization/locale';
import { holds, type SessionProfile } from '../../shell/session-profile';

/**
 * Settings > Company structure (redesigned, owner 13 Dec 2026): a live org chart where a click on
 * any box shows that unit's head, people and positions beside the chart, and the same menu leads to
 * Departments, Positions, Levels, Legal entities, Work week, Public holidays and Language and
 * numbers. `?asOf=` still shows the chart as it stood on a date.
 *
 * Presentation only: every rule (which level may sit under which, what a change needs) stays in the
 * Organization API, and every form is offered only to a person whose permission it needs.
 */

interface Shared {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly profile: SessionProfile | undefined;
  readonly structure: CompanyStructure;
}

const viewOf = (asked: string | undefined): StructureView =>
  STRUCTURE_VIEWS.find((one) => one === asked) ?? 'chart';

const ADD: Partial<Record<StructureView, { readonly permission: string; readonly label: string }>> =
  {
    chart: { permission: 'organization.unit.manage', label: 'admin.org.addDepartment' },
    departments: { permission: 'organization.unit.manage', label: 'admin.org.addDepartment' },
    positions: { permission: 'organization.position.manage', label: 'admin.org.addPositionButton' },
    levels: { permission: 'organization.unit-type.manage', label: 'admin.org.addLevel' },
    entities: { permission: 'organization.legal-entity.manage', label: 'admin.org.register' },
  };

const AddButton = ({
  t,
  language,
  profile,
  view,
}: Omit<Shared, 'back' | 'structure'> & { readonly view: StructureView }): ReactNode => {
  const add = ADD[view];
  if (add === undefined || !holds(profile, add.permission)) return null;
  const target = view === 'chart' ? 'departments' : view;
  return (
    <a href={`/organization?view=${target}&lang=${language}#add`} className={BUTTON_PRIMARY}>
      {t(add.label)}
    </a>
  );
};

const AsOf = ({
  t,
  language,
  asOf,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly asOf: string | undefined;
}): ReactNode => (
  <form method="get" action="/organization" className="flex items-center gap-2 text-sm">
    <input type="hidden" name="lang" value={language} />
    <label className="flex items-center gap-2">
      {t('admin.org.asOf')}
      <input
        type="date"
        name="asOf"
        defaultValue={asOf}
        className="h-9 rounded-md border border-border bg-background px-2"
      />
    </label>
    <button type="submit" className="h-9 rounded-md border border-border px-3 font-medium">
      {t('admin.org.show')}
    </button>
  </form>
);

const Chart = ({
  shared,
  unitId,
  asOf,
}: {
  readonly shared: Shared;
  readonly unitId: string | undefined;
  readonly asOf: string | undefined;
}): ReactNode => {
  const { t, language, profile, structure } = shared;
  const selected = structure.units.some((one) => one.node.unit.id === unitId) ? unitId : undefined;
  return (
    <>
      <StructureFigures t={t} language={language} structure={structure} />
      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
        <AsOf t={t} language={language} asOf={asOf} />
        <div className={`grid gap-6 ${selected === undefined ? '' : 'xl:grid-cols-[1fr_22rem]'}`}>
          <div className="overflow-x-auto py-2">
            <OrgChart
              t={t}
              language={language}
              structure={structure}
              selected={selected}
              asOf={asOf}
            />
          </div>
          {selected === undefined ? null : (
            <UnitPanel
              {...shared}
              unitId={selected}
              canRename={holds(profile, 'organization.unit.manage')}
              canAddUnit={holds(profile, 'organization.unit.manage')}
              canBudget={holds(profile, 'organization.establishment.manage')}
              canApproveBudget={holds(profile, 'organization.establishment.approve')}
            />
          )}
        </div>
      </section>
    </>
  );
};

const choicesOf = (structure: CompanyStructure, language: Language) => ({
  unitTypes: structure.unitTypes
    .filter((one) => one.status === 'active')
    .map((one) => ({ value: one.id, label: one.name[language] ?? one.code })),
  units: structure.units.map((one) => ({
    value: one.node.unit.id,
    label: one.node.unit.name[language] ?? one.node.unit.code,
  })),
});

const Form = ({
  shared,
  view,
}: {
  readonly shared: Shared;
  readonly view: StructureView;
}): ReactNode => {
  const { t, language, back, profile, structure } = shared;
  const add = ADD[view];
  if (add === undefined || !holds(profile, add.permission)) return null;
  const choices = choicesOf(structure, language);
  const forms: Partial<Record<StructureView, ReactNode>> = {
    departments: (
      <UnitForm
        t={t}
        back={back}
        language={language}
        unitTypes={choices.unitTypes}
        units={choices.units}
      />
    ),
    positions: <PositionForm t={t} back={back} language={language} />,
    levels: <UnitTypeForm t={t} back={back} language={language} />,
    entities: (
      <LegalEntityForm
        t={t}
        back={back}
        language={language}
        options={registrationOptionsOf(
          structure.unitTypes,
          structure.units.map((one) => one.node.unit),
          language,
        )}
      />
    ),
  };
  return (
    <div id="add" className="scroll-mt-24">
      {forms[view]}
    </div>
  );
};

type CompanyTime = Awaited<ReturnType<typeof loadCompanyTime>>;

const Time = ({
  shared,
  view,
  time,
}: {
  readonly shared: Shared;
  readonly view: 'week' | 'holidays';
  readonly time: CompanyTime | undefined;
}): ReactNode => {
  const { t, language, back, profile, structure } = shared;
  if (time === undefined || !holds(profile, 'organization.calendar.manage')) {
    return <p className="text-sm text-muted-foreground">{t('admin.org.timeReadOnly')}</p>;
  }
  if (view === 'week' || time.calendar === undefined) {
    return (
      <WorkingWeekForm
        t={t}
        back={back}
        calendar={time.calendar}
        timeZone={structure.settings?.timeZone ?? 'Asia/Amman'}
        yearStart={`${String(new Date().getUTCFullYear())}-01-01`}
      />
    );
  }
  return (
    <HolidaysCard
      t={t}
      back={back}
      language={language}
      calendarId={time.calendar.id}
      holidays={time.holidays}
    />
  );
};

const General = ({ shared }: { readonly shared: Shared }): ReactNode => {
  const { t, language, back, profile, structure } = shared;
  return holds(profile, 'organization.tenant-settings.manage') ? (
    <SettingsForm t={t} back={back} settings={structure.settings} />
  ) : (
    <SettingsSection
      t={organizationTranslator(language)}
      settings={structure.settings}
      valueOf={t}
    />
  );
};

interface BodyProps {
  /** Settings > Company structure > Work sites (owner, 14 Dec 2026). */
  readonly sites: ReactNode;
  readonly shared: Shared;
  readonly view: StructureView;
  readonly unitId: string | undefined;
  readonly asOf: string | undefined;
  readonly time: CompanyTime | undefined;
}

const Body = ({ shared, view, unitId, asOf, time, sites }: BodyProps): ReactNode => {
  const listed = { ...shared, back: `/organization?view=${view}&lang=${shared.language}` };
  const lists: Partial<Record<StructureView, ReactNode>> = {
    departments: <DepartmentsList {...listed} />,
    positions: <PositionsList {...listed} />,
    levels: <LevelsList {...listed} />,
    entities: <EntitiesList {...listed} />,
  };
  if (view === 'chart') return <Chart shared={shared} unitId={unitId} asOf={asOf} />;
  if (view === 'week' || view === 'holidays')
    return <Time shared={shared} view={view} time={time} />;
  if (view === 'general') return <General shared={shared} />;
  if (view === 'sites') return sites;
  return (
    <>
      {lists[view]}
      <Form shared={shared} view={view} />
    </>
  );
};

const OrganizationPage = async ({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> => {
  const context = await pageContext('/organization', searchParams);
  const { language, t, profile, back } = context;
  const view = viewOf(context.parameter('view'));
  const asOf = context.parameter('asOf');
  const timed = view === 'week' || view === 'holidays';
  const [structure, time] = await Promise.all([
    loadStructure(view === 'chart' ? asOf : undefined),
    timed && holds(profile, 'organization.calendar.manage')
      ? loadCompanyTime()
      : Promise.resolve(undefined),
  ]);
  const shared: Shared = { t, language, back, profile, structure };

  return (
    <div dir={directionOf(language)} lang={language} className="flex flex-col gap-6 p-8">
      <PageHeading title={t(`admin.org.heading.${view}`)} lead={t(`admin.org.lead.${view}`)}>
        <AddButton t={t} language={language} profile={profile} view={view} />
      </PageHeading>
      <FlashBanner flash={context.flash} language={language} />
      <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
        <StructureMenu t={t} language={language} structure={structure} current={view} />
        <div className="flex min-w-0 flex-col gap-6">
          <Body
            shared={shared}
            view={view}
            unitId={context.parameter('unit')}
            asOf={asOf}
            time={time}
            sites={
              view === 'sites' ? (
                <WorkSitesSection
                  t={t}
                  language={language}
                  profile={profile}
                  edit={context.parameter('edit')}
                  rulesPage={context.parameter('rulesPage')}
                />
              ) : null
            }
          />
        </div>
      </div>
    </div>
  );
};

export default OrganizationPage;
