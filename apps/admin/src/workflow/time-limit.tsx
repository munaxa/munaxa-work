import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';

import { ConfirmDelete } from '../shell/confirm-delete';
import type { Translate } from '../shell/locale';
import type { Flow } from './flows';
import { setStepTimeLimit } from './time-limit-actions';

/**
 * A flow's time limit for each step (owner, 13 Dec 2026): shown on the opened flow, and changed
 * there by HR. A target only: Approvals counts what waits longer, nothing moves on its own.
 */

/** "2 days" when the hours make whole days, otherwise "36 hours". */
export const limitText = (t: Translate, hours: number): string =>
  hours % 24 === 0
    ? t('admin.flows.timeLimit.days').replace('{count}', String(hours / 24))
    : t('admin.flows.timeLimit.hours').replace('{count}', String(hours));

const FIELD = 'rounded-md border border-border bg-background px-2 py-1.5 text-sm';

const Hidden = ({
  back,
  subject,
}: {
  readonly back: string;
  readonly subject: NonNullable<Flow['limitSubject']>;
}): ReactNode => (
  <>
    <input type="hidden" name="back" value={back} />
    <input type="hidden" name="subjectKind" value={subject.kind} />
    <input type="hidden" name="subjectId" value={subject.id} />
  </>
);

const LimitForm = ({
  t,
  back,
  subject,
  hours,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly subject: NonNullable<Flow['limitSubject']>;
  readonly hours: number | undefined;
}): ReactNode => {
  const inDays = hours === undefined || hours % 24 === 0;
  const shown = hours === undefined ? 2 : inDays ? hours / 24 : hours;
  return (
    <form action={setStepTimeLimit} className="flex items-center gap-2">
      <Hidden back={back} subject={subject} />
      <label className="sr-only" htmlFor="time-limit-count">
        {t('admin.flows.timeLimit.count')}
      </label>
      <input
        id="time-limit-count"
        name="count"
        type="number"
        min={1}
        max={8760}
        step={1}
        required
        defaultValue={shown}
        className={`${FIELD} w-20`}
      />
      <label className="sr-only" htmlFor="time-limit-unit">
        {t('admin.flows.timeLimit.unit')}
      </label>
      <select
        id="time-limit-unit"
        name="unit"
        defaultValue={inDays ? 'days' : 'hours'}
        className={FIELD}
      >
        <option value="days">{t('admin.flows.timeLimit.unitDays')}</option>
        <option value="hours">{t('admin.flows.timeLimit.unitHours')}</option>
      </select>
      <Button type="submit" size="sm">
        {t('admin.flows.timeLimit.save')}
      </Button>
    </form>
  );
};

export const TimeLimitSide = ({
  t,
  back,
  flow,
  canSet,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly flow: Flow;
  readonly canSet: boolean;
}): ReactNode => {
  const subject = flow.limitSubject;
  if (subject === undefined) return null;
  const hours = flow.timeLimitHours;
  return (
    <section className="flex flex-col gap-2 border-t border-border pt-3">
      <h3 className="text-sm font-semibold">{t('admin.flows.timeLimit.title')}</h3>
      <p className="text-sm">
        {hours === undefined ? t('admin.flows.timeLimit.none') : limitText(t, hours)}
      </p>
      {canSet ? <LimitForm t={t} back={back} subject={subject} hours={hours} /> : null}
      {canSet && hours !== undefined ? (
        <div>
          <ConfirmDelete
            action={setStepTimeLimit}
            fields={{ back, subjectKind: subject.kind, subjectId: subject.id, remove: '1' }}
            label={t('admin.flows.timeLimit.remove')}
            title={t('admin.confirmDelete.timeLimitTitle')}
            message={t('admin.confirmDelete.timeLimitMessage')}
            confirm={t('admin.confirmDelete.yes')}
            cancel={t('admin.confirmDelete.cancel')}
          />
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">{t('admin.flows.timeLimit.note')}</p>
    </section>
  );
};
