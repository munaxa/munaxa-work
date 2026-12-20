import type { ReactNode } from 'react';
import type { LeavePolicyView } from '@work/leave/contracts';
import type { OrganizationCalendarView } from '@work/organization/contracts';

import type { Language, Translate } from '../shell/locale';
import { SidePanel } from '../shell/side-panel';
import { WeekendCard, weekendOf } from './weekend-card';

/**
 * The three small cards above the leave-type table in Settings › Leave (owner, 20 Dec 2026,
 * approved mockup): the weekend (Change opens it in a side panel), one person's days and the
 * leave year (Open goes to their part further down the page).
 */

const CARD =
  'flex min-h-24 flex-1 basis-60 flex-col gap-1 rounded-2xl border border-border border-s-4 border-s-primary bg-card p-4 shadow-sm';
const LINK = 'text-sm font-semibold text-primary hover:underline';

const Head = ({
  title,
  action,
}: {
  readonly title: string;
  readonly action: ReactNode;
}): ReactNode => (
  <div className="flex items-start justify-between gap-2">
    <h2 className="font-semibold">{title}</h2>
    {action}
  </div>
);

const monthName = (month: number, language: Language): string =>
  new Intl.DateTimeFormat(language === 'ar' ? 'ar-JO' : 'en-GB', {
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2026, month - 1, 1)));

const yearStartOf = (
  t: Translate,
  language: Language,
  rules: readonly LeavePolicyView[],
): string => {
  const rule = rules.find((one) => one.status === 'published');
  if (rule === undefined) return t('admin.leaveSettings.yearNotSet');
  return t('admin.leaveSettings.yearStarts')
    .replace('{day}', String(rule.leaveYearStartDay ?? 1))
    .replace('{month}', monthName(rule.leaveYearStartMonth ?? 1, language));
};

const WeekendStrip = ({
  t,
  back,
  calendar,
  canChange,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly calendar: OrganizationCalendarView | undefined;
  readonly canChange: boolean;
}): ReactNode => (
  <section className={CARD}>
    <Head
      title={t('admin.weekend.title')}
      action={
        canChange ? (
          <SidePanel
            label={t('admin.leaveEdit.change')}
            title={t('admin.weekend.title')}
            variant="ghost"
            closeLabel={t('admin.confirmDelete.cancel')}
          >
            <WeekendCard
              t={t}
              back={back}
              calendar={calendar}
              canChange
              yearStart={`${String(new Date().getUTCFullYear())}-01-01`}
            />
          </SidePanel>
        ) : null
      }
    />
    <p className="text-sm">
      {calendar === undefined
        ? t('admin.weekend.notSet')
        : weekendOf(calendar)
            .map((day) => t(`admin.org.weekday.${String(day)}`))
            .join(', ')}
    </p>
  </section>
);

export const SettingsStrip = ({
  t,
  language,
  back,
  calendar,
  canWeekend,
  canSetDays,
  rules,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  /** Undefined when the reader may not read the company calendar. */
  readonly calendar: { readonly value: OrganizationCalendarView | undefined } | undefined;
  readonly canWeekend: boolean;
  readonly canSetDays: boolean;
  readonly rules: readonly LeavePolicyView[];
}): ReactNode => (
  <div className="flex flex-wrap gap-4">
    {calendar === undefined ? null : (
      <WeekendStrip t={t} back={back} calendar={calendar.value} canChange={canWeekend} />
    )}
    {canSetDays ? (
      <section className={CARD}>
        <Head
          title={t('admin.leaveSettings.setDaysTitle')}
          action={
            <a className={LINK} href="#set-days">
              {t('admin.leaveSettings.open')}
            </a>
          }
        />
        <p className="text-sm">{t('admin.leaveSettings.setDaysLead')}</p>
      </section>
    ) : null}
    <section className={CARD}>
      <Head
        title={t('admin.leaveSettings.yearTitle')}
        action={
          <a className={LINK} href="#leave-year">
            {t('admin.leaveSettings.open')}
          </a>
        }
      />
      <p className="text-sm">{yearStartOf(t, language, rules)}</p>
    </section>
  </div>
);
