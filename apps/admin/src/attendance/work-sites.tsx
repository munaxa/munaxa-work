import type { ReactNode } from 'react';
import { Badge, Button, Card, TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';
import type { SiteRuleView, WorkSitesView, WorkSiteView } from '@work/attendance/contracts';

import { FormCard, SelectInput, TextInput, type Choice } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

import { jobLookup, type JobPerson } from '../shell/choices';
import { JobName } from '../shell/job-name';

import { PeoplePicker, type PeoplePickerLabels } from './people-picker';
import { SiteAreaPicker, type SiteMapLabels } from './site-map';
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
const WORK_BUTTON =
  'inline-flex h-8 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium ' +
  'text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 ' +
  'focus-visible:ring-ring/50';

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
  `/attendance/work-sites?lang=${language}&edit=${encodeURIComponent(siteId)}`;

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

export const SitesList = ({
  t,
  language,
  back,
  sites,
}: Props & { readonly sites: readonly WorkSiteView[] }): ReactNode => (
  <Card className="flex flex-col gap-4 p-6">
    <h2 className="text-lg font-medium">{t('admin.workSites.sites')}</h2>
    {sites.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t('admin.workSites.noSites')}</p>
    ) : (
      <Table>
        <THead>
          <TR>
            <TH>{t('admin.workSites.name')}</TH>
            <TH>{t('admin.workSites.radius')}</TH>
            <TH>{t('admin.workSites.state')}</TH>
            <TH>
              <span className="sr-only">{t('admin.workSites.actions')}</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {sites.map((site) => (
            <TR key={site.id}>
              <TD>{site.name}</TD>
              <TD>
                <bdi>{site.radiusMetres}</bdi> {t('admin.workSites.metres')}
              </TD>
              <TD>
                <Badge tone={site.active ? 'success' : 'muted'}>
                  {t(site.active ? 'admin.workSites.on' : 'admin.workSites.off')}
                </Badge>
              </TD>
              <TD>
                <div className="flex flex-wrap items-center gap-2">
                  <a className={WORK_BUTTON} href={editHref(language, site.id)}>
                    {t('admin.workSites.change')}
                  </a>
                  <form action={removeWorkSite}>
                    <input type="hidden" name="back" value={back} />
                    <input type="hidden" name="siteId" value={site.id} />
                    <input type="hidden" name="expectedVersion" value={site.version} />
                    <Button type="submit" variant="outline" size="sm" className={WORK_OUTLINE}>
                      {t('admin.workSites.remove')}
                    </Button>
                  </form>
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    )}
  </Card>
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

/** Who is held to one site or not checked. Everybody else may use any active site. */
const RulesTable = ({
  t,
  back,
  sites,
  rules,
  jobs,
}: Props & {
  readonly sites: readonly WorkSiteView[];
  readonly rules: readonly SiteRuleView[];
  readonly jobs: ReadonlyMap<string, JobPerson>;
}): ReactNode => (
  <Card className="flex flex-col gap-4 p-6">
    <div className="flex flex-col gap-1">
      <h2 className="text-lg font-medium">{t('admin.workSites.people')}</h2>
      <p className="text-sm text-muted-foreground">{t('admin.workSites.peopleLead')}</p>
    </div>
    {rules.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t('admin.workSites.noRules')}</p>
    ) : (
      <Table>
        <THead>
          <TR>
            <TH>{t('admin.workSites.person')}</TH>
            <TH>{t('admin.workSites.rule')}</TH>
            <TH>
              <span className="sr-only">{t('admin.workSites.actions')}</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {rules.map((rule) => (
            <TR key={rule.employmentId}>
              <TD>
                {jobs.get(rule.employmentId) === undefined ? (
                  t('admin.workSites.unnamed')
                ) : (
                  <JobName job={jobs.get(rule.employmentId)} employmentId={rule.employmentId} />
                )}
              </TD>
              <TD>{ruleText(t, rule, sites)}</TD>
              <TD>
                <form action={setSiteRule}>
                  <input type="hidden" name="back" value={back} />
                  <input type="hidden" name="employmentId" value={rule.employmentId} />
                  <input type="hidden" name="choice" value="any" />
                  <Button type="submit" variant="outline" size="sm" className={WORK_OUTLINE}>
                    {t('admin.workSites.clearRule')}
                  </Button>
                </form>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    )}
  </Card>
);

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
}: Props & {
  readonly sites: readonly WorkSiteView[];
  readonly rules: readonly SiteRuleView[];
  readonly people: readonly JobPerson[];
}): ReactNode => (
  <>
    <RulesTable
      t={t}
      language={language}
      back={back}
      sites={sites}
      rules={rules}
      jobs={jobLookup(people)}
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
