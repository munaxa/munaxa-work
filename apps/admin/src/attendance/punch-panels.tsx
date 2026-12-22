import type { ReactNode } from 'react';
import { Button, Field, Input } from '@munaxa/ui';
import type { TimeEventView } from '@work/attendance/contracts';

import { FieldRow, SelectInput, TextAreaInput } from '../shell/form-kit';
import { PanelCancel, SidePanel } from '../shell/side-panel';
import { correctPunchDirectly } from './actions';
import { wallTimeOf } from './punch-time';

/**
 * HR's punch fixes in a side panel (owner pick 22 Dec 2026, "Tabs plus side panel"): "Add a missing
 * punch" above the list, and "Change the time" / "Take it out" in each punch's ••• menu. The same
 * direct correction as before (`attendance.correct.direct`, HR only): it applies at once, the day
 * is worked out again, and the original punch stays in the history.
 */

const EVENT_KINDS = ['clock_in', 'clock_out', 'break_start', 'break_end'] as const;
const REASONS = ['forgot-punch', 'device-fault', 'wrong-time', 'other'] as const;

export interface PanelDay {
  readonly t: (key: string) => string;
  readonly employmentId: string;
  readonly attendanceDate: string;
  readonly zone: string;
  readonly back: string;
}

const DayFields = ({ day, kind }: { readonly day: PanelDay; readonly kind: string }): ReactNode => (
  <>
    <input type="hidden" name="back" value={day.back} />
    <input type="hidden" name="employmentId" value={day.employmentId} />
    <input type="hidden" name="attendanceDate" value={day.attendanceDate} />
    <input type="hidden" name="zone" value={day.zone} />
    <input type="hidden" name="kind" value={kind} />
  </>
);

const Why = ({ t }: { readonly t: (key: string) => string }): ReactNode => (
  <>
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

const SaveRow = ({ t, lead }: { readonly t: (key: string) => string; readonly lead: string }) => (
  <>
    <p className="text-xs text-muted-foreground">{lead}</p>
    <div className="flex flex-wrap gap-2">
      <Button type="submit" size="sm">
        {t('admin.dayPage.save')}
      </Button>
      <PanelCancel label={t('admin.dayPage.cancel')} />
    </div>
  </>
);

const KindAndTime = ({
  t,
  kind,
  time,
}: {
  readonly t: (key: string) => string;
  readonly kind: string;
  readonly time?: string;
}): ReactNode => (
  <FieldRow>
    <SelectInput
      name="eventKind"
      label={t('admin.punchFix.type')}
      defaultValue={kind}
      choices={EVENT_KINDS.map((value) => ({ value, label: t(`attendance.event.${value}`) }))}
    />
    <Field label={t('admin.dayPage.newTime')} hint={t('admin.punchFix.timeHint')}>
      <Input
        name="time"
        type="time"
        dir="ltr"
        required
        {...(time === undefined ? {} : { defaultValue: time })}
      />
    </Field>
  </FieldRow>
);

/** "Add a missing punch": the filled button above the punch list. */
export const AddPunchPanel = ({ day }: { readonly day: PanelDay }): ReactNode => (
  <SidePanel
    label={`+ ${day.t('admin.dayPage.add')}`}
    title={day.t('admin.dayPage.add')}
    variant="default"
    size="md"
    closeLabel={day.t('admin.dayPage.close')}
  >
    <form action={correctPunchDirectly} className="flex flex-col gap-4">
      <DayFields day={day} kind="add_event" />
      <KindAndTime t={day.t} kind="clock_out" />
      <Why t={day.t} />
      <SaveRow t={day.t} lead={day.t('admin.dayPage.fromNow')} />
    </form>
  </SidePanel>
);

/** The punch being fixed, as the panel names it: "Clock in at 08:04". */
const ThisPunch = ({
  day,
  event,
}: {
  readonly day: PanelDay;
  readonly event: TimeEventView;
}): ReactNode => (
  <p className="rounded-lg bg-primary/5 px-3 py-2 text-sm">
    {day.t('admin.dayPage.punchOf').replace('{kind}', day.t(`attendance.event.${event.kind}`))}{' '}
    <bdi className="font-semibold tabular-nums">{wallTimeOf(event.occurredAt, day.zone)}</bdi>
  </p>
);

const MENU_ITEM = 'block w-full rounded-lg px-3 py-2 text-start hover:bg-muted';

/** One punch's ••• menu: change its time, or take it out. Each opens its own side panel. */
export const PunchMenu = ({
  day,
  event,
}: {
  readonly day: PanelDay;
  readonly event: TimeEventView;
}): ReactNode => (
  <details className="relative inline-block">
    <summary
      aria-label={day.t('admin.dayPage.actions')}
      className="flex size-9 cursor-pointer list-none items-center justify-center rounded-lg border border-border bg-card hover:bg-muted"
    >
      <span aria-hidden="true" className="text-lg leading-none">
        •••
      </span>
    </summary>
    <div className="absolute end-0 z-10 mt-1 flex min-w-48 flex-col rounded-xl border border-border bg-card p-1 text-sm shadow-lg">
      <SidePanel
        plain
        className={MENU_ITEM}
        label={day.t('admin.dayPage.changeTime')}
        title={day.t('admin.dayPage.changeTime')}
        closeLabel={day.t('admin.dayPage.close')}
      >
        <form action={correctPunchDirectly} className="flex flex-col gap-4">
          <DayFields day={day} kind="amend_event" />
          <input type="hidden" name="targetEventId" value={event.eventId} />
          <ThisPunch day={day} event={event} />
          <KindAndTime t={day.t} kind={event.kind} time={wallTimeOf(event.occurredAt, day.zone)} />
          <Why t={day.t} />
          <SaveRow t={day.t} lead={day.t('admin.dayPage.fromNow')} />
        </form>
      </SidePanel>
      <SidePanel
        plain
        className={`${MENU_ITEM} text-destructive`}
        label={day.t('admin.dayPage.takeOut')}
        title={day.t('admin.dayPage.takeOut')}
        closeLabel={day.t('admin.dayPage.close')}
      >
        <form action={correctPunchDirectly} className="flex flex-col gap-4">
          <DayFields day={day} kind="remove_event" />
          <input type="hidden" name="targetEventId" value={event.eventId} />
          <ThisPunch day={day} event={event} />
          <Why t={day.t} />
          <SaveRow t={day.t} lead={day.t('admin.dayPage.takeOutLead')} />
        </form>
      </SidePanel>
    </div>
  </details>
);
