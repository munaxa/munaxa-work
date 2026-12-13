import type { ReactNode } from 'react';

import type { Choice } from '../shell/form-kit';
import type { SessionProfile } from '../shell/session-profile';

import { AccountsForm } from './accounts-form';
import type { PayrollWorkspace } from './api';
import { DefinitionsSection, GroupsSection } from './configuration';
import { DeductionForm } from './controls';
import { ExtraSalariesForm } from './extra-salaries-form';
import type { Language, Translate } from './locale';
import { LogoForm } from './logo-form';
import { OvertimeForm } from './overtime-form';
import { ProvidentFundSetup, type ProvidentSetupData } from './provident-form';
import { GroupForm, PeriodForm } from './setup-forms';

/**
 * Settings › Pay (owner, 13 Dec 2026: approved design). The long page of stacked forms became a
 * grouped menu and an overview of cards; each setting opens on its own (`?view=setup&part=…`) with
 * the same forms, rights and actions as before. Nothing about how pay is worked out changed.
 */

export const PAY_PARTS = [
  'month',
  'groups',
  'overtime',
  'extraSalaries',
  'deductions',
  'providentFund',
  'accounts',
  'logo',
] as const;
export type PayPart = (typeof PAY_PARTS)[number];

const GROUPS: readonly { readonly key: string; readonly parts: readonly PayPart[] }[] = [
  { key: 'everyMonth', parts: ['month'] },
  {
    key: 'howPay',
    parts: ['groups', 'overtime', 'extraSalaries', 'deductions', 'providentFund'],
  },
  { key: 'accountant', parts: ['accounts'] },
  { key: 'payslip', parts: ['logo'] },
];

const BADGE: Readonly<Record<PayPart, string>> = {
  month: 'MO',
  groups: 'PG',
  overtime: 'OT',
  extraSalaries: 'XS',
  deductions: 'DE',
  providentFund: 'PF',
  accounts: 'JA',
  logo: 'LG',
};

export const payPartOf = (requested: string | undefined): PayPart | undefined =>
  PAY_PARTS.find((part) => part === requested);

const partHref = (language: Language, part?: PayPart): string =>
  `/payroll?view=setup${part === undefined ? '' : `&part=${part}`}&lang=${language}`;

export interface PaySettingsProps {
  readonly t: Translate;
  readonly language: Language;
  readonly legalEntities: readonly Choice[];
  readonly profile: SessionProfile | undefined;
  readonly workspace: PayrollWorkspace;
  readonly provident?: ProvidentSetupData | undefined;
}

/** The settings' own menu, grouped as in the design. */
const PayMenu = ({
  t,
  language,
  current,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly current: PayPart | undefined;
}): ReactNode => (
  <nav aria-label={t('admin.paySettings.menu')} className="flex flex-col gap-4">
    <a
      href={partHref(language)}
      aria-current={current === undefined ? 'page' : undefined}
      className={`rounded-lg px-3 py-2 text-sm font-semibold ${
        current === undefined ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
      }`}
    >
      {t('admin.paySettings.overview')}
    </a>
    {GROUPS.map((group) => (
      <div key={group.key} className="flex flex-col gap-1">
        <span className="px-3 text-xs font-bold tracking-wide text-muted-foreground uppercase">
          {t(`admin.paySettings.group.${group.key}`)}
        </span>
        {group.parts.map((part) => (
          <a
            key={part}
            href={partHref(language, part)}
            aria-current={part === current ? 'page' : undefined}
            className={`rounded-lg px-3 py-2 text-sm ${
              part === current
                ? 'bg-primary font-semibold text-primary-foreground'
                : 'text-foreground hover:bg-muted'
            }`}
          >
            {t(`admin.paySettings.part.${part}.title`)}
          </a>
        ))}
      </div>
    ))}
  </nav>
);

/** What a card says is set now, from what the page already read. */
const currentOf = (t: Translate, part: PayPart, props: PaySettingsProps): string | undefined => {
  const groups = props.workspace.groups ?? [];
  const open = (props.workspace.periods?.items ?? []).filter((one) => one.status === 'open');
  const fill = (key: string, value: number): string => t(key).replaceAll('{count}', String(value));
  switch (part) {
    case 'month':
      return fill('admin.paySettings.now.openMonths', open.length);
    case 'groups':
      return fill('admin.paySettings.now.groups', groups.length);
    case 'deductions':
      return props.workspace.definitions === undefined
        ? undefined
        : fill('admin.paySettings.now.deductions', props.workspace.definitions.length);
    default:
      return undefined;
  }
};

const Card = ({
  t,
  language,
  part,
  now,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly part: PayPart;
  readonly now: string | undefined;
}): ReactNode => (
  <li className="flex items-start gap-4 rounded-2xl border border-[#e6dfe3] bg-white p-5 shadow-sm">
    <span
      aria-hidden="true"
      className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#f4eaef] text-xs font-bold text-[#6e1e43]"
    >
      {BADGE[part]}
    </span>
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="text-[15px] font-semibold text-[#1a1a1f]">
        {t(`admin.paySettings.part.${part}.title`)}
      </span>
      <span className="text-sm text-[#4a4450]">{t(`admin.paySettings.part.${part}.lead`)}</span>
      {now === undefined ? null : (
        <span className="text-sm font-semibold text-[#3b0d22]">{now}</span>
      )}
    </span>
    <a
      href={partHref(language, part)}
      className="shrink-0 text-sm font-semibold text-primary underline-offset-4 hover:underline"
    >
      {t('admin.paySettings.change')} →
    </a>
  </li>
);

/** The overview: a banner when no month is open, then one card per setting, by group. */
const Overview = (props: PaySettingsProps): ReactNode => {
  const { t, language, workspace } = props;
  const open = (workspace.periods?.items ?? []).some((one) => one.status === 'open');
  return (
    <div className="flex flex-col gap-6">
      {open ? null : (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#3b0d22] p-6 text-white">
          <span className="flex flex-col gap-1">
            <span className="text-lg font-semibold">{t('admin.paySettings.noMonth')}</span>
            <span className="text-sm text-[#f3e3ea]">{t('admin.paySettings.noMonthLead')}</span>
          </span>
          <a
            href={partHref(language, 'month')}
            className="rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-[#3b0d22]"
          >
            {t('admin.paySettings.part.month.title')} →
          </a>
        </div>
      )}
      {GROUPS.map((group) => (
        <section key={group.key} className="flex flex-col gap-3">
          <h2 className="font-display text-base font-bold">
            {t(`admin.paySettings.group.${group.key}`)}
          </h2>
          <ul className="grid gap-3 xl:grid-cols-2">
            {group.parts.map((part) => (
              <Card
                key={part}
                t={t}
                language={language}
                part={part}
                now={currentOf(t, part, props)}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
};

type PartProps = PaySettingsProps & { readonly groups: NonNullable<PayrollWorkspace['groups']> };

/** One setting on its own, with the same forms as before. */
const PARTS: Readonly<Record<PayPart, (props: PartProps) => ReactNode>> = {
  month: ({ t, language, profile, groups, workspace }) => (
    <PeriodForm {...{ t, language, profile, groups }} periods={workspace.periods?.items ?? []} />
  ),
  groups: ({ t, language, profile, groups, workspace, legalEntities }) => (
    <div className="flex flex-col gap-6">
      <GroupsSection t={t} language={language} groups={workspace.groups} />
      {groups.length === 0 ? <GroupForm {...{ t, language, legalEntities, profile }} /> : null}
    </div>
  ),
  overtime: ({ t, language, profile, groups }) =>
    groups.map((group) => (
      <OvertimeForm key={group.payrollGroupId} {...{ t, language, group, profile }} />
    )),
  extraSalaries: ({ t, language, profile, groups }) =>
    groups.map((group) => (
      <ExtraSalariesForm key={group.payrollGroupId} {...{ t, language, group, profile }} />
    )),
  deductions: ({ t, language, profile, workspace }) => (
    <div className="flex flex-col gap-6">
      <DefinitionsSection
        t={t}
        language={language}
        definitions={workspace.definitions}
        group={workspace.definitionsGroup}
      />
      <DeductionForm {...{ t, language, profile }} group={workspace.definitionsGroup} />
    </div>
  ),
  providentFund: ({ t, language, provident }) => (
    <ProvidentFundSetup t={t} language={language} setup={provident} />
  ),
  accounts: ({ t, language, profile, groups }) =>
    groups.map((group) => (
      <AccountsForm key={group.payrollGroupId} {...{ t, language, group, profile }} />
    )),
  logo: ({ t, language, profile }) => <LogoForm t={t} language={language} profile={profile} />,
};

const Part = ({ part, ...props }: PaySettingsProps & { readonly part: PayPart }): ReactNode =>
  PARTS[part]({ ...props, groups: props.workspace.groups ?? [] });

export const PaySettings = ({
  part,
  ...props
}: PaySettingsProps & { readonly part: PayPart | undefined }): ReactNode => (
  <div id="pay-setup" className="grid scroll-mt-24 gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
    <PayMenu t={props.t} language={props.language} current={part} />
    <div className="flex min-w-0 flex-col gap-6">
      {part === undefined ? <Overview {...props} /> : <Part part={part} {...props} />}
    </div>
  </div>
);
