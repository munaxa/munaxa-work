import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { ScheduleView, ShiftView } from '@work/attendance/contracts';

import { BilingualInput, FieldRow, SelectInput, TextInput } from '../shell/form-kit';
import { PanelCancel, SidePanel } from '../shell/side-panel';

import { changeRota, changeShift } from './definition-actions';
import { nameIn, type Language } from './locale';

/**
 * "Change" on a shift and on a rota (owner test 20 Dec 2026), each in a side panel. A change
 * applies from the chosen date (today unless changed): days before it keep the times they were
 * worked out with, so attendance and payroll already done do not move.
 */

type Translate = (key: string) => string;

const KINDS = ['fixed', 'flexible', 'night'] as const;
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

const FromDate = ({ t, today }: { readonly t: Translate; readonly today: string }): ReactNode => (
  <TextInput
    name="effectiveFrom"
    type="date"
    label={t('admin.definitionChange.from')}
    hint={t('admin.definitionChange.fromHint')}
    required
    defaultValue={today}
  />
);

const Buttons = ({ t }: { readonly t: Translate }): ReactNode => (
  <div className="flex flex-wrap justify-end gap-2">
    <PanelCancel label={t('admin.confirmDelete.cancel')} />
    <Button type="submit" size="sm">
      {t('admin.definitionChange.save')}
    </Button>
  </div>
);

/** The break and how late or early still counts as on time. */
const BreakAndGrace = ({
  t,
  shift,
}: {
  readonly t: Translate;
  readonly shift: ShiftView;
}): ReactNode => (
  <>
    <FieldRow>
      <TextInput
        name="breakStart"
        type="time"
        label={t('admin.definitionChange.breakStart')}
        hint={t('admin.definitionChange.breakHint')}
        defaultValue={shift.breakStartLocal?.slice(0, 5) ?? ''}
      />
      <TextInput
        name="breakEnd"
        type="time"
        label={t('admin.definitionChange.breakEnd')}
        defaultValue={shift.breakEndLocal?.slice(0, 5) ?? ''}
      />
    </FieldRow>
    <FieldRow>
      <TextInput
        name="graceInMinutes"
        type="number"
        inputMode="numeric"
        label={t('admin.shiftForm.graceIn')}
        defaultValue={String(shift.graceInMinutes)}
      />
      <TextInput
        name="graceOutMinutes"
        type="number"
        inputMode="numeric"
        label={t('admin.shiftForm.graceOut')}
        defaultValue={String(shift.graceOutMinutes)}
      />
    </FieldRow>
  </>
);

export const ShiftChange = ({
  t,
  language,
  shift,
  back,
  today,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly shift: ShiftView;
  readonly back: string;
  readonly today: string;
}): ReactNode => (
  <SidePanel
    label={t('admin.definitionChange.change')}
    title={`${t('admin.definitionChange.shiftTitle')}: ${nameIn(shift.name, language)}`}
    closeLabel={t('admin.confirmDelete.cancel')}
  >
    <form action={changeShift} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="lang" value={language} />
      <input type="hidden" name="shiftId" value={shift.shiftId} />
      <input type="hidden" name="expectedVersion" value={String(shift.version)} />
      <BilingualInput
        name="name"
        label={t('admin.shiftForm.name')}
        language={language}
        defaultValue={shift.name}
      />
      <SelectInput
        name="kind"
        label={t('admin.shiftForm.kind')}
        choices={KINDS.map((kind) => ({ value: kind, label: t(`admin.shiftForm.kinds.${kind}`) }))}
        required
        defaultValue={(KINDS as readonly string[]).includes(shift.kind) ? shift.kind : 'fixed'}
      />
      <FieldRow>
        <TextInput
          name="startLocal"
          type="time"
          label={t('admin.shiftForm.start')}
          required
          defaultValue={shift.startLocal.slice(0, 5)}
        />
        <TextInput
          name="endLocal"
          type="time"
          label={t('admin.shiftForm.end')}
          required
          defaultValue={shift.endLocal.slice(0, 5)}
        />
      </FieldRow>
      <BreakAndGrace t={t} shift={shift} />
      <FromDate t={t} today={today} />
      <Buttons t={t} />
    </form>
  </SidePanel>
);

/** A day of the cycle: its weekday when the cycle is a week from a Monday, else "Day n". */
const dayLabel = (t: Translate, schedule: ScheduleView, position: number): string => {
  const anchorDay = new Date(`${schedule.cycleAnchorDate}T00:00:00Z`).getUTCDay();
  if (schedule.cycleLengthDays === 7) {
    const weekday = (anchorDay + 6 + position) % 7;
    return t(`admin.definitionChange.weekday.${WEEKDAYS[weekday] ?? 'mon'}`);
  }
  return t('admin.definitionChange.dayN').replace('{n}', String(position + 1));
};

export const RotaChange = ({
  t,
  language,
  schedule,
  shifts,
  back,
  today,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly schedule: ScheduleView;
  readonly shifts: readonly ShiftView[];
  readonly back: string;
  readonly today: string;
}): ReactNode => {
  const placed = new Map(
    (schedule.placements ?? []).map((placement) => [placement.cyclePosition, placement.shiftId]),
  );
  const choices = shifts
    .filter((shift) => shift.status === 'published')
    .map((shift) => ({ value: shift.shiftId, label: nameIn(shift.name, language) }));
  return (
    <SidePanel
      label={t('admin.definitionChange.change')}
      title={`${t('admin.definitionChange.rotaTitle')}: ${nameIn(schedule.name, language)}`}
      closeLabel={t('admin.confirmDelete.cancel')}
      size="sm"
    >
      <form action={changeRota} className="flex flex-col gap-4">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="scheduleId" value={schedule.scheduleId} />
        <input type="hidden" name="expectedVersion" value={String(schedule.version)} />
        <input type="hidden" name="cycleLengthDays" value={String(schedule.cycleLengthDays)} />
        <BilingualInput
          name="name"
          label={t('admin.rotaForm.name')}
          language={language}
          defaultValue={schedule.name}
        />
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">{t('admin.definitionChange.eachDay')}</p>
          {Array.from({ length: schedule.cycleLengthDays }, (_, position) => (
            <SelectInput
              key={position}
              name={`day.${String(position)}`}
              label={dayLabel(t, schedule, position)}
              choices={[{ value: '', label: t('admin.definitionChange.dayOff') }, ...choices]}
              defaultValue={placed.get(position) ?? ''}
            />
          ))}
        </div>
        <FromDate t={t} today={today} />
        <Buttons t={t} />
      </form>
    </SidePanel>
  );
};
