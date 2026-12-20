import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { AttendanceExceptionView } from '@work/attendance/contracts';

import { SelectInput, TextAreaInput } from '../shell/form-kit';
import { PanelCancel, SidePanel } from '../shell/side-panel';

import { correctPunchDirectly } from './actions';
import { COMPANY_ZONE } from './exact';
import type { AttendanceProps } from './frame';
import type { Language } from './locale';
import { wallTimeOf } from './punch-time';
import { dayHref } from './register';

/**
 * The Fix side panel of Attendance > To fix (owner test 20 Dec 2026): add the missing punch, or
 * take out the stray one, with a reason; the day is worked out again at once.
 */

const REASONS = ['forgot-punch', 'device-fault', 'wrong-time', 'other'] as const;

/** "Clock in at 17:00 has no clock out": the problem in one sentence, with the punch's time. */
export const sentence = (t: (key: string) => string, item: AttendanceExceptionView): string => {
  const at = item.punch === undefined ? undefined : wallTimeOf(item.punch.occurredAt, COMPANY_ZONE);
  const key = `admin.toFix.problem.${item.kind}`;
  return at === undefined ? t(`attendance.exception.${item.kind}`) : t(key).replace('{time}', at);
};

/** The punch HR adds to close the gap: a clock-out for an open clock-in, and so on. */
const MISSING: Readonly<Record<string, string>> = {
  missing_clock_out: 'clock_out',
  missing_clock_in: 'clock_in',
  missing_break_end: 'break_end',
};

/** Add the missing punch, or take out the stray one. */
const WhatToDo = ({
  t,
  item,
}: AttendanceProps & { readonly item: AttendanceExceptionView }): ReactNode => {
  const adds = MISSING[item.kind];
  return (
    <>
      <SelectInput
        name="kind"
        label={t('admin.punchFix.what')}
        required
        defaultValue={adds === undefined ? 'remove_event' : 'add_event'}
        choices={[
          ...(adds === undefined
            ? []
            : [{ value: 'add_event', label: t(`admin.toFix.add.${adds}`) }]),
          ...(item.punch === undefined
            ? []
            : [{ value: 'remove_event', label: t('admin.toFix.remove') }]),
        ]}
      />
      {adds === undefined ? null : (
        <>
          <input type="hidden" name="eventKind" value={adds} />
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{t('admin.toFix.time')}</span>
            <input
              name="time"
              type="time"
              dir="ltr"
              className="h-10 rounded-lg border border-border bg-background px-3"
            />
            <span className="text-xs text-muted-foreground">{t('admin.toFix.timeHint')}</span>
          </label>
        </>
      )}
    </>
  );
};

const Why = ({ t }: AttendanceProps): ReactNode => (
  <>
    <SelectInput
      name="reasonCode"
      label={t('admin.punchFix.reason')}
      required
      defaultValue="forgot-punch"
      choices={REASONS.map((reason) => ({
        value: reason,
        label: t(`admin.punchFix.reasons.${reason}`),
      }))}
    />
    <TextAreaInput name="justification" label={t('admin.punchFix.note')} required />
  </>
);

/** Fix in a side panel: add the missing punch, or take out the stray one. */
export const FixPanel = ({
  t,
  language,
  item,
  who,
  back,
}: AttendanceProps & {
  readonly language: Language;
  readonly item: AttendanceExceptionView;
  readonly who: string;
  readonly back: string;
}): ReactNode => {
  const punchTime =
    item.punch === undefined ? undefined : wallTimeOf(item.punch.occurredAt, COMPANY_ZONE);
  return (
    <SidePanel
      label={t('admin.toFix.fix')}
      title={`${t('admin.toFix.fixTitle')}: ${who}`}
      variant="default"
      closeLabel={t('admin.confirmDelete.cancel')}
    >
      <p className="text-sm">
        <bdi>{item.attendanceDate}</bdi> · {sentence(t, item)}
      </p>
      <form action={correctPunchDirectly} className="flex flex-col gap-4">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="employmentId" value={item.employmentId} />
        <input type="hidden" name="attendanceDate" value={item.attendanceDate} />
        <input type="hidden" name="zone" value={COMPANY_ZONE} />
        {punchTime === undefined ? null : (
          <input type="hidden" name="nextDayIfBefore" value={punchTime} />
        )}
        {item.punch === undefined ? null : (
          <input type="hidden" name="targetEventId" value={item.punch.eventId} />
        )}
        <WhatToDo t={t} item={item} />
        <Why t={t} />
        <div className="flex flex-wrap justify-end gap-2">
          <PanelCancel label={t('admin.confirmDelete.cancel')} />
          <Button type="submit" size="sm">
            {t('admin.toFix.save')}
          </Button>
        </div>
      </form>
      <a
        className="text-sm text-primary underline underline-offset-4"
        href={dayHref(item.employmentId, item.attendanceDate, language)}
      >
        {t('admin.toFix.openDay')}
      </a>
    </SidePanel>
  );
};
