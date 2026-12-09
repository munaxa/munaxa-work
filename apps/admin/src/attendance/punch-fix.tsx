import type { ReactNode } from 'react';
import { Field, Input } from '@munaxa/ui';
import type { TimeEventView } from '@work/attendance/contracts';

import { FieldRow, FormCard, SelectInput, TextAreaInput } from '../shell/form-kit';
import { correctPunchDirectly } from './actions';
import { wallTimeOf } from './punch-time';

/**
 * "Fix a punch" on an employee's day (owner, 9 Dec 2026: HR fixes it directly; only HR).
 *
 * One form for the three things HR does: add a missing punch, change a punch's time, take a punch
 * out. It applies at once and the day is recalculated; the original punch stays in the list below,
 * marked as replaced, and the correction is kept with who made it and why. Shown only to somebody
 * holding `attendance.correct.direct`; Attendance refuses it on the person's own day anyway.
 */

const EVENT_KINDS = ['clock_in', 'clock_out', 'break_start', 'break_end'] as const;
const REASONS = ['forgot-punch', 'device-fault', 'wrong-time', 'other'] as const;

/** The punches that still count: none that a later correction replaced. */
const currentPunches = (events: readonly TimeEventView[]): TimeEventView[] => {
  const replaced = new Set(events.flatMap((event) => event.supersedesEventId ?? []));
  return events
    .filter((event) => !replaced.has(event.eventId))
    .sort((left, right) => String(left.occurredAt).localeCompare(String(right.occurredAt)));
};

export const PunchFix = ({
  t,
  employmentId,
  attendanceDate,
  zone,
  events,
  back,
}: {
  readonly t: (key: string) => string;
  readonly employmentId: string;
  readonly attendanceDate: string;
  readonly zone: string;
  readonly events: readonly TimeEventView[];
  readonly back: string;
}): ReactNode => (
  <FormCard
    title={t('admin.punchFix.title')}
    description={t('admin.punchFix.lead')}
    action={correctPunchDirectly}
    back={back}
    submitLabel={t('admin.punchFix.submit')}
  >
    <input type="hidden" name="employmentId" value={employmentId} />
    <input type="hidden" name="attendanceDate" value={attendanceDate} />
    <input type="hidden" name="zone" value={zone} />
    <FieldRow>
      <SelectInput
        name="kind"
        label={t('admin.punchFix.what')}
        required
        defaultValue="add_event"
        choices={[
          { value: 'add_event', label: t('admin.punchFix.add') },
          { value: 'amend_event', label: t('admin.punchFix.change') },
          { value: 'remove_event', label: t('admin.punchFix.remove') },
        ]}
      />
      <SelectInput
        name="targetEventId"
        label={t('admin.punchFix.which')}
        hint={t('admin.punchFix.whichHint')}
        choices={currentPunches(events).map((event) => ({
          value: event.eventId,
          label: `${t(`attendance.event.${event.kind}`)} ${wallTimeOf(event.occurredAt, zone)}`,
        }))}
      />
    </FieldRow>
    <WhenAndWhy t={t} />
  </FormCard>
);

/** The punch's type and time, and why it is being fixed. */
const WhenAndWhy = ({ t }: { readonly t: (key: string) => string }): ReactNode => (
  <>
    <FieldRow>
      <SelectInput
        name="eventKind"
        label={t('admin.punchFix.type')}
        defaultValue="clock_in"
        choices={EVENT_KINDS.map((kind) => ({ value: kind, label: t(`attendance.event.${kind}`) }))}
      />
      <Field label={t('admin.punchFix.time')} hint={t('admin.punchFix.timeHint')}>
        <Input name="time" type="time" dir="ltr" />
      </Field>
    </FieldRow>
    <SelectInput
      name="reasonCode"
      label={t('admin.punchFix.reason')}
      required
      choices={REASONS.map((reason) => ({
        value: reason,
        label: t(`admin.punchFix.reasons.${reason}`),
      }))}
    />
    <TextAreaInput name="justification" label={t('admin.punchFix.note')} required />
  </>
);
