import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { SiteRuleView, WorkSitesView, WorkSiteView } from '@work/attendance/contracts';

import { ConfirmDelete } from '../shell/confirm-delete';
import { FormCard, SelectInput, TextInput, type Choice } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

import { jobLookup, type JobPerson } from '../shell/choices';
import { positionOf } from '../shell/page-numbers';
import { UiIcon } from '../shell/ui-icons';

import { PersonCell } from './overview-people';
import { PeoplePicker, type PeoplePickerLabels } from './people-picker';
import { SiteAreaPicker, type SiteMapLabels } from './site-map';
import { Head, ListPanel, Pill, RowButton } from './view-frame';
import { addWorkSite, changeWorkSite, removeWorkSite, setSiteRule } from './work-site-actions';

/**
 * The clock-in areas screen's pieces (ADR-0084, owner decision 2 Dec 2026: block outside the
 * area). Sites are listed with their radius and whether they are on; one form adds a site or
 * changes the one chosen with `?edit=`; a second sets how one person is checked.
 */

interface Props {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

const mapLabels = (t: Translate): SiteMapLabels => ({
  map: t('admin.workSites.map'),
  unavailable: t('admin.workSites.mapUnavailable'),
  hint: t('admin.workSites.mapHint'),
  latitude: t('admin.workSites.latitude'),
  longitude: t('admin.workSites.longitude'),
  radius: t('admin.workSites.radius'),
  metres: t('admin.workSites.metres'),
});

/**
 * Work's own maroon on every control of this screen (owner ask 6 Dec 2026), not the grey defaults:
 * the main action filled, the row actions outlined in the brand colour.
 */
const WORK_OUTLINE = 'border-primary/50 text-primary hover:bg-primary/10 hover:text-primary';

const pickerLabels = (t: Translate): PeoplePickerLabels => ({
  search: t('admin.workSites.pickSearch'),
  sortBy: t('admin.workSites.pickSort'),
  byNumber: t('admin.workSites.pickByNumber'),
  byName: t('admin.workSites.pickByName'),
  selectShown: t('admin.workSites.pickAllShown'),
  clear: t('admin.workSites.pickClear'),
  chosen: t('admin.workSites.pickChosen'),
  nobody: t('admin.workSites.pickNobody'),
  noName: t('admin.workSites.unnamed'),
});

const editHref = (language: Language, siteId: string): string =>
  `/organization?view=sites&lang=${language}&edit=${encodeURIComponent(siteId)}`;

/** Whether the check is on, in one sentence, so nobody has to infer it from a table. */
export const CheckingNotice = ({
  t,
  view,
}: Props & { readonly view: WorkSitesView }): ReactNode => (
  <div
    role="status"
    className={
      view.checking
        ? 'rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm'
        : 'rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm'
    }
  >
    {t(view.checking ? 'admin.workSites.checkingOn' : 'admin.workSites.checkingOff')}
  </div>
);

const SiteRow = ({
  t,
  language,
  back,
  site,
}: Props & { readonly site: WorkSiteView }): ReactNode => (
  <tr className="border-b border-border last:border-0">
    <td className="px-3 py-3">
      <span className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="work-tone-rose grid size-10 shrink-0 place-items-center rounded-xl text-[var(--work-ink)]"
        >
          <UiIcon name="building" size={20} />
        </span>
        <span className="font-semibold">{site.name}</span>
      </span>
    </td>
    <td className="px-3 py-3 whitespace-nowrap tabular-nums">
      <bdi>{site.radiusMetres}</bdi> {t('admin.workSites.metres')}
    </td>
    <td className="px-3 py-3">
      <Pill tone={site.active ? 'green' : 'muted'}>
        {t(site.active ? 'admin.workSites.on' : 'admin.workSites.off')}
      </Pill>
    </td>
    <td className="px-3 py-3">
      <span className="flex items-center justify-end gap-2">
        <RowButton
          href={editHref(language, site.id)}
          label={t('admin.workSites.change')}
          strong={false}
        />
        <ConfirmDelete
          action={removeWorkSite}
          fields={{ back, siteId: site.id, expectedVersion: String(site.version) }}
          label={t('admin.workSites.remove')}
          title={t('admin.confirmDelete.workSiteTitle')}
          message={t('admin.confirmDelete.workSiteMessage')}
          confirm={t('admin.confirmDelete.yes')}
          cancel={t('admin.confirmDelete.cancel')}
        />
      </span>
    </td>
  </tr>
);

/** The work sites in the table every Attendance list uses. */
export const SitesList = ({
  t,
  language,
  back,
  sites,
}: Props & { readonly sites: readonly WorkSiteView[] }): ReactNode => (
  <section id="areas" className="flex min-w-0 flex-col gap-3">
    <h2 className="font-display text-lg font-semibold">{t('admin.workSites.sites')}</h2>
    <ListPanel
      t={t}
      language={language}
      position={undefined}
      href={() => back}
      empty={sites.length === 0 ? t('admin.workSites.noSites') : undefined}
    >
      <table className="w-full text-sm">
        <Head
          labels={[
            t('admin.workSites.name'),
            t('admin.workSites.radius'),
            t('admin.workSites.state'),
            '',
          ]}
        />
        <tbody>
          {sites.map((site) => (
            <SiteRow key={site.id} t={t} language={language} back={back} site={site} />
          ))}
        </tbody>
      </table>
    </ListPanel>
  </section>
);

/** Adds a site, or changes `editing` when one was chosen. */
export const SiteForm = ({
  t,
  language,
  back,
  sites,
  editing,
}: Props & {
  readonly sites: readonly WorkSiteView[];
  readonly editing: WorkSiteView | undefined;
}): ReactNode => (
  <FormCard
    title={t(editing === undefined ? 'admin.workSites.add' : 'admin.workSites.changeTitle')}
    description={t('admin.workSites.formLead')}
    action={editing === undefined ? addWorkSite : changeWorkSite}
    back={back}
    submitLabel={t(editing === undefined ? 'admin.workSites.addSubmit' : 'admin.workSites.save')}
  >
    {editing === undefined ? null : (
      <>
        <input type="hidden" name="siteId" value={editing.id} />
        <input type="hidden" name="expectedVersion" value={editing.version} />
      </>
    )}
    <TextInput
      name="name"
      label={t('admin.workSites.name')}
      required
      maxLength={120}
      {...(editing === undefined ? {} : { defaultValue: editing.name })}
    />
    <SiteAreaPicker
      key={editing?.id ?? 'new'}
      {...(editing === undefined ? {} : { initial: editing })}
      others={sites.filter((site) => site.id !== editing?.id)}
      language={language}
      labels={mapLabels(t)}
    />
    {editing === undefined ? null : (
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={editing.active} />
        {t('admin.workSites.activeLabel')}
      </label>
    )}
  </FormCard>
);

const ruleText = (t: Translate, rule: SiteRuleView, sites: readonly WorkSiteView[]): string =>
  rule.mode === 'remote'
    ? t('admin.workSites.ruleRemote')
    : t('admin.workSites.ruleSite').replace(
        '{site}',
        sites.find((site) => site.id === rule.siteId)?.name ?? '—',
      );

const RULES_SIZE = 10;

const RuleRow = ({
  t,
  back,
  rule,
  sites,
  jobs,
}: Omit<Props, 'language'> & {
  readonly rule: SiteRuleView;
  readonly sites: readonly WorkSiteView[];
  readonly jobs: ReadonlyMap<string, JobPerson>;
}): ReactNode => (
  <tr className="border-b border-border last:border-0">
    <td className="px-3 py-3">
      {jobs.get(rule.employmentId) === undefined ? (
        <span className="text-muted-foreground">{t('admin.workSites.unnamed')}</span>
      ) : (
        <PersonCell job={jobs.get(rule.employmentId)} employmentId={rule.employmentId} />
      )}
    </td>
    <td className="px-3 py-3">
      <Pill tone={rule.mode === 'remote' ? 'sky' : 'lavender'}>{ruleText(t, rule, sites)}</Pill>
    </td>
    <td className="px-3 py-3">
      <form action={setSiteRule} className="flex justify-end">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="employmentId" value={rule.employmentId} />
        <input type="hidden" name="choice" value="any" />
        <Button type="submit" variant="outline" size="sm" className={WORK_OUTLINE}>
          {t('admin.workSites.clearRule')}
        </Button>
      </form>
    </td>
  </tr>
);

/** Who is held to one site or not checked, ten a page. Everybody else may use any active site. */
const RulesTable = ({
  t,
  language,
  back,
  sites,
  rules,
  jobs,
  page,
}: Props & {
  readonly sites: readonly WorkSiteView[];
  readonly rules: readonly SiteRuleView[];
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly page: number;
}): ReactNode => {
  const position = positionOf(page, RULES_SIZE, rules.length);
  const first = (position.page - 1) * RULES_SIZE;
  return (
    <section id="people" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">{t('admin.workSites.people')}</h2>
        <p className="text-sm text-muted-foreground">{t('admin.workSites.peopleLead')}</p>
      </div>
      <ListPanel
        t={t}
        language={language}
        position={position}
        href={(number) =>
          `/organization?view=sites&lang=${language}&rulesPage=${String(number)}#people`
        }
        empty={rules.length === 0 ? t('admin.workSites.noRules') : undefined}
      >
        <table className="w-full text-sm">
          <Head labels={[t('admin.workSites.person'), t('admin.workSites.rule'), '']} />
          <tbody>
            {rules.slice(first, first + RULES_SIZE).map((rule) => (
              <RuleRow key={rule.employmentId} {...{ t, back, rule, sites, jobs }} />
            ))}
          </tbody>
        </table>
      </ListPanel>
    </section>
  );
};

const ruleChoices = (t: Translate, sites: readonly WorkSiteView[]): Choice[] => [
  { value: 'any', label: t('admin.workSites.choiceAny') },
  { value: 'remote', label: t('admin.workSites.choiceRemote') },
  ...sites.map((site) => ({
    value: `site:${site.id}`,
    label: t('admin.workSites.choiceSite').replace('{site}', site.name),
  })),
];

/** The rules, and the form that sets one person's. Only active sites are offered. */
export const PeopleRules = ({
  t,
  language,
  back,
  sites,
  rules,
  people,
  page,
}: Props & {
  readonly sites: readonly WorkSiteView[];
  readonly rules: readonly SiteRuleView[];
  readonly people: readonly JobPerson[];
  readonly page: number;
}): ReactNode => (
  <>
    <RulesTable
      t={t}
      language={language}
      back={back}
      sites={sites}
      rules={rules}
      jobs={jobLookup(people)}
      page={page}
    />
    <FormCard
      title={t('admin.workSites.setRule')}
      description={t('admin.workSites.setRuleLead')}
      action={setSiteRule}
      back={back}
      submitLabel={t('admin.workSites.save')}
    >
      <PeoplePicker
        people={people.filter((person) => !person.ended)}
        language={language}
        labels={pickerLabels(t)}
      />
      <SelectInput
        name="choice"
        label={t('admin.workSites.rule')}
        choices={ruleChoices(
          t,
          sites.filter((site) => site.active),
        )}
        required
        hint={t('admin.workSites.ruleHint')}
      />
    </FormCard>
  </>
);
