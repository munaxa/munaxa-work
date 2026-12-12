import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { ProvidentFundView, ProvidentMemberView } from '@work/payroll/contracts';

import { apiRead } from '../shell/api-request';
import { employmentChoices, employmentNames } from '../shell/choices';
import { FieldRow, FormCard, SelectInput, TextInput } from '../shell/form-kit';
import { formatDate } from '../shell/format';
import { holds, type SessionProfile } from '../shell/session-profile';
import type { Language, Translate } from './locale';

import { saveProvidentFund, saveProvidentMember } from './provident-actions';
import { percentOf } from './provident';

/**
 * The company provident fund on Pay setup (ADR-0100; owner, 12 Dec 2026): the employee's and the
 * company's percentage and what they are taken from, then who is in the fund. Payroll takes the
 * employee's share on each member's payslip and books the company's share as a cost on top.
 * `payroll.manage` only, like the rest of setup.
 */

const MANAGE = 'payroll.manage';

/** A percentage field's starting value: the one in force, if any. */
const shownPercent = (basisPoints: number | undefined): { readonly defaultValue?: string } =>
  basisPoints === undefined ? {} : { defaultValue: percentOf(basisPoints) };

/** What the fund takes now, and the version a save replaces. */
const CurrentTerms = ({
  t,
  current,
}: {
  readonly t: Translate;
  readonly current: ProvidentFundView['terms'][number] | undefined;
}): ReactNode =>
  current === undefined ? (
    <p className="text-sm text-muted-foreground">{t('admin.providentFund.none')}</p>
  ) : (
    <>
      <input type="hidden" name="expectedVersion" value={String(current.fundVersion)} />
      <p className="text-sm">
        {t('admin.providentFund.current')
          .replace('{employee}', percentOf(current.employeeBasisPoints))
          .replace('{company}', percentOf(current.employerBasisPoints))
          .replace('{base}', t(`admin.providentFund.bases.${current.base}`))}
      </p>
    </>
  );

const TermsForm = ({
  t,
  back,
  fund,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly fund: ProvidentFundView;
}): ReactNode => {
  const current = fund.terms[0];
  return (
    <FormCard
      title={t('admin.providentFund.title')}
      description={t('admin.providentFund.lead')}
      action={saveProvidentFund}
      back={back}
      submitLabel={t('admin.providentFund.save')}
    >
      <CurrentTerms t={t} current={current} />
      <FieldRow>
        <TextInput
          name="employeePercent"
          label={t('admin.providentFund.employee')}
          inputMode="decimal"
          dir="ltr"
          required
          {...shownPercent(current?.employeeBasisPoints)}
        />
        <TextInput
          name="employerPercent"
          label={t('admin.providentFund.company')}
          inputMode="decimal"
          dir="ltr"
          required
          {...shownPercent(current?.employerBasisPoints)}
        />
      </FieldRow>
      <FieldRow>
        <SelectInput
          name="base"
          label={t('admin.providentFund.base')}
          choices={['basic', 'fixed_pay'].map((value) => ({
            value,
            label: t(`admin.providentFund.bases.${value}`),
          }))}
          defaultValue={current?.base ?? 'basic'}
          required
        />
        <TextInput
          name="effectiveFrom"
          type="date"
          label={t('admin.providentFund.from')}
          required
        />
      </FieldRow>
    </FormCard>
  );
};

const LeaveForm = ({
  t,
  back,
  member,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly member: ProvidentMemberView;
}): ReactNode => (
  <form action={saveProvidentMember} className="flex flex-wrap items-end gap-2">
    <input type="hidden" name="back" value={back} />
    <input type="hidden" name="employmentId" value={member.employmentId} />
    <input type="hidden" name="joinedOn" value={member.joinedOn} />
    <input type="hidden" name="expectedVersion" value={String(member.memberVersion)} />
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {t('admin.providentFund.leftOn')}
      <input
        name="leftOn"
        type="date"
        required
        className="rounded-md border border-border bg-background px-2 py-1 text-sm"
      />
    </label>
    <button type="submit" className="rounded-md border border-border px-3 py-1 text-sm">
      {t('admin.providentFund.leave')}
    </button>
  </form>
);

const Members = ({
  t,
  language,
  back,
  members,
  names,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly members: readonly ProvidentMemberView[];
  readonly names: ReadonlyMap<string, string>;
}): ReactNode => (
  <Card className="flex flex-col gap-3 p-6">
    <h2 className="text-lg font-medium">{t('admin.providentFund.members')}</h2>
    {members.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t('admin.providentFund.noMembers')}</p>
    ) : (
      <ul className="divide-y divide-border">
        {members.map((member) => (
          <li
            key={member.employmentId}
            className="flex flex-wrap items-center justify-between gap-3 py-2"
          >
            <span className="flex flex-col text-sm">
              <span className="font-medium">
                {names.get(member.employmentId) ?? t('admin.providentFund.unnamed')}
              </span>
              <span className="text-muted-foreground">
                {member.leftOn === undefined
                  ? t('admin.providentFund.since').replace(
                      '{date}',
                      formatDate(member.joinedOn, language),
                    )
                  : t('admin.providentFund.between')
                      .replace('{from}', formatDate(member.joinedOn, language))
                      .replace('{to}', formatDate(member.leftOn, language))}
              </span>
            </span>
            {member.leftOn === undefined ? <LeaveForm t={t} back={back} member={member} /> : null}
          </li>
        ))}
      </ul>
    )}
  </Card>
);

const JoinForm = ({
  t,
  back,
  jobs,
  members,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly jobs: readonly { readonly value: string; readonly label: string }[];
  readonly members: readonly ProvidentMemberView[];
}): ReactNode => {
  const inFund = new Set(
    members.filter((member) => member.leftOn === undefined).map((member) => member.employmentId),
  );
  const versions = new Map(members.map((member) => [member.employmentId, member.memberVersion]));
  return (
    <FormCard
      title={t('admin.providentFund.addTitle')}
      description={t('admin.providentFund.addLead')}
      action={saveProvidentMember}
      back={back}
      submitLabel={t('admin.providentFund.add')}
    >
      <FieldRow>
        <SelectInput
          name="employmentId"
          label={t('admin.providentFund.job')}
          choices={jobs
            .filter((job) => !inFund.has(job.value))
            .map((job) => ({
              value: `${job.value}|${String(versions.get(job.value) ?? '')}`,
              label: job.label,
            }))}
          required
        />
        <TextInput name="joinedOn" type="date" label={t('admin.providentFund.joinedOn')} required />
      </FieldRow>
    </FormCard>
  );
};

/** What the provident fund screen shows: the fund, and the jobs that can join it. */
export interface ProvidentSetupData {
  readonly fund: ProvidentFundView;
  readonly jobs: readonly { readonly value: string; readonly label: string }[];
  readonly names: ReadonlyMap<string, string>;
}

/** Reads the fund for somebody holding `payroll.manage`; nothing for anybody else. */
export const loadProvidentSetup = async (
  language: Language,
  profile: SessionProfile | undefined,
): Promise<ProvidentSetupData | undefined> => {
  if (!holds(profile, MANAGE)) return undefined;
  const [fund, jobs, names] = await Promise.all([
    apiRead<ProvidentFundView>('/payroll/provident-fund'),
    employmentChoices(language),
    employmentNames(language),
  ]);
  return fund === undefined ? undefined : { fund, jobs, names };
};

/** The fund's terms, who is in it, and adding somebody; nothing when it was not read. */
export const ProvidentFundSetup = ({
  t,
  language,
  setup,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly setup: ProvidentSetupData | undefined;
}): ReactNode => {
  if (setup === undefined) return null;
  const { fund, jobs, names } = setup;
  const back = `/payroll?view=setup&lang=${language}#provident-fund`;
  return (
    <div id="provident-fund" className="flex scroll-mt-24 flex-col gap-4">
      <TermsForm t={t} back={back} fund={fund} />
      <Members t={t} language={language} back={back} members={fund.members} names={names} />
      <JoinForm t={t} back={back} jobs={jobs} members={fund.members} />
    </div>
  );
};
