import type { ReactNode } from 'react';
import type { LeaveTypeView } from '@work/leave/contracts';

import { FormCard, InlineAction, SelectInput, TextInput } from '../shell/form-kit';
import type { Translate } from '../shell/locale';
import { closeAdvanceLeave, openAdvanceLeave } from './advance-actions';

/**
 * Leave taken ahead, on one person's leave standing (owner ask, 7 Dec 2026): what HR opened from
 * next year's leave for them, and the form to open or close it. Without it, a leave type whose days
 * come from a balance refuses a request bigger than what is left.
 */

export interface AdvanceView {
  readonly employmentId: string;
  readonly leaveTypeId: string;
  readonly allowedMinutes: number;
  readonly note: string;
  readonly openedAt: string;
  /** Last day it counts; after 31 December of the year it was opened it ends by itself. */
  readonly endsOn?: string;
}

const DAY_MINUTES = 480;

const daysOf = (minutes: number): string => String(Math.round((minutes / DAY_MINUTES) * 10) / 10);

const OpenList = ({
  t,
  back,
  advances,
  names,
  canChange,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly advances: readonly AdvanceView[];
  readonly names: ReadonlyMap<string, string>;
  readonly canChange: boolean;
}): ReactNode =>
  advances.length === 0 ? (
    <p className="text-sm text-muted-foreground">{t('admin.advance.none')}</p>
  ) : (
    <ul className="flex flex-col gap-2">
      {advances.map((advance) => (
        <li
          key={advance.leaveTypeId}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm dark:border-amber-700 dark:bg-amber-950"
        >
          <span>
            <strong>{names.get(advance.leaveTypeId) ?? t('admin.advance.aType')}</strong>
            {' · '}
            {t('admin.advance.upTo').replace('{days}', daysOf(advance.allowedMinutes))}
            {advance.endsOn === undefined
              ? null
              : ` · ${t('admin.advance.until').replace('{date}', advance.endsOn)}`}
            {' · '}
            <span className="text-muted-foreground">{advance.note}</span>
          </span>
          {canChange ? (
            <InlineAction
              action={closeAdvanceLeave}
              back={back}
              fields={{ employmentId: advance.employmentId, leaveTypeId: advance.leaveTypeId }}
              label={t('admin.advance.close')}
            />
          ) : null}
        </li>
      ))}
    </ul>
  );

export const AdvanceLeave = ({
  t,
  back,
  employmentId,
  advances,
  types,
  names,
  canChange,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly employmentId: string;
  readonly advances: readonly AdvanceView[];
  readonly types: readonly LeaveTypeView[];
  readonly names: ReadonlyMap<string, string>;
  readonly canChange: boolean;
}): ReactNode => (
  <section className="flex flex-col gap-4">
    <div className="flex flex-col gap-1">
      <h2 className="text-lg font-medium">{t('admin.advance.title')}</h2>
      <p className="text-sm text-muted-foreground">{t('admin.advance.lead')}</p>
    </div>
    <OpenList t={t} back={back} advances={advances} names={names} canChange={canChange} />
    {canChange ? (
      <FormCard
        title={t('admin.advance.open')}
        description={t('admin.advance.openLead')}
        action={openAdvanceLeave}
        back={back}
        submitLabel={t('admin.advance.open')}
      >
        <input type="hidden" name="employmentId" value={employmentId} />
        <SelectInput
          name="leaveTypeId"
          label={t('admin.advance.type')}
          required
          choices={types
            .filter((type) => type.unit === 'days' && type.status === 'published')
            .map((type) => ({
              value: type.leaveTypeId,
              label: names.get(type.leaveTypeId) ?? type.code,
            }))}
        />
        <TextInput name="days" type="number" label={t('admin.advance.days')} required />
        <TextInput name="note" label={t('admin.advance.note')} required />
      </FormCard>
    ) : null}
  </section>
);
