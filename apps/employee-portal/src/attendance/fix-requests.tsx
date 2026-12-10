import { Button, Field, Input, Select, Textarea } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { askPunchFix, withdrawPunchFix } from '../app/attendance-actions';
import type { Language, Translate } from '../shell/locale';
import { Empty, Panel, StatusPill, type Status } from '../shell/page-parts';
import { clockTime, dayLabel } from './time';
import type { OwnAttendance, OwnRequest } from './views';

/**
 * Asking HR to fix a missed punch, and the reader's requests with HR's answers (owner, 10 Dec
 * 2026). Only today and the last few days, a few a month; nothing changes until HR approves.
 */

const TONE: Readonly<Record<string, Status>> = {
  requested: 'warning',
  applied: 'success',
  approved: 'success',
  rejected: 'danger',
  withdrawn: 'muted',
};

/** Today and the days before it a request may be for, newest first, as `YYYY-MM-DD`. */
export const requestableDays = (today: string, days: number): readonly string[] => {
  const start = new Date(`${today}T12:00:00Z`);

  if (Number.isNaN(start.getTime())) return [];
  return Array.from({ length: days + 1 }, (_, back) =>
    new Date(start.getTime() - back * 86_400_000).toISOString().slice(0, 10),
  );
};

export const FixRequests = ({
  attendance,
  t,
  language,
}: {
  readonly attendance: OwnAttendance;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const allowance = attendance.requestAllowance ?? { days: 7, perMonth: 5, usedThisMonth: 0 };
  const left = Math.max(0, allowance.perMonth - allowance.usedThisMonth);
  const requests = attendance.ownRequests ?? [];
  return (
    <div id="fix-requests" className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Panel icon="clock" title={t('ui.attendance.askTitle')}>
        <p className="text-sm text-muted-foreground">{t('ui.attendance.askHint')}</p>
        <p className="text-sm font-semibold">
          {t('ui.attendance.requestsLeft', {
            left: String(left),
            perMonth: String(allowance.perMonth),
          })}
        </p>
        {left === 0 ? (
          <Empty icon="info">{t('ui.attendance.noRequestsLeft')}</Empty>
        ) : (
          <AskForm attendance={attendance} t={t} language={language} />
        )}
      </Panel>
      <Panel icon="listChecks" title={t('ui.attendance.myRequests')}>
        {requests.length === 0 ? (
          <Empty icon="info">{t('ui.attendance.noRequests')}</Empty>
        ) : (
          <ul className="flex flex-col gap-2">
            {requests.map((request) => (
              <RequestRow
                key={request.correctionId}
                request={request}
                zone={attendance.zone}
                t={t}
                language={language}
              />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
};

/** The day, the punch, the real time and what happened. */
const AskForm = ({
  attendance,
  t,
  language,
}: {
  readonly attendance: OwnAttendance;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const days = attendance.requestAllowance?.days ?? 7;
  const firstMissed = attendance.missedPunches?.[0];

  return (
    <form action={askPunchFix} className="flex flex-col gap-4">
      <input type="hidden" name="lang" value={language} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label={t('ui.attendance.askDay')} htmlFor="fix-day" required>
          <Select
            id="fix-day"
            name="attendanceDate"
            defaultValue={firstMissed?.attendanceDate}
            required
          >
            {requestableDays(attendance.today, days).map((day) => (
              <option key={day} value={day}>
                {dayLabel(day, language)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('ui.attendance.askPunch')} htmlFor="fix-kind" required>
          <Select
            id="fix-kind"
            name="punchKind"
            defaultValue={firstMissed?.kind === 'missing_clock_in' ? 'clock_in' : 'clock_out'}
            required
          >
            <option value="clock_in">{t('attendance.kinds.clock_in')}</option>
            <option value="clock_out">{t('attendance.kinds.clock_out')}</option>
          </Select>
        </Field>
        <Field label={t('ui.attendance.askTime')} htmlFor="fix-time" required>
          <Input id="fix-time" name="time" type="time" required />
        </Field>
      </div>
      <Field label={t('ui.attendance.askReason')} htmlFor="fix-reason" required>
        <Textarea
          id="fix-reason"
          name="reason"
          maxLength={500}
          rows={2}
          required
          placeholder={t('ui.attendance.askReasonHint')}
        />
      </Field>
      <div className="flex justify-end">
        <Button type="submit">{t('ui.attendance.askSend')}</Button>
      </div>
    </form>
  );
};

const RequestRow = ({
  request,
  zone,
  t,
  language,
}: {
  readonly request: OwnRequest;
  readonly zone: string;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <li className="flex flex-col gap-1 rounded-xl border px-4 py-3">
    <div className="flex flex-wrap items-center gap-3">
      <span className="flex-1 font-semibold">
        {t(`attendance.kinds.${request.punchKind}`)}{' '}
        <bdi>{clockTime(request.occurredAt, zone, language)}</bdi>
      </span>
      <time dateTime={request.attendanceDate} className="text-sm">
        {dayLabel(request.attendanceDate, language)}
      </time>
      <StatusPill status={TONE[request.state] ?? 'muted'}>
        {t(`ui.attendance.requestState.${request.state}`)}
      </StatusPill>
    </div>
    <p className="text-sm text-muted-foreground">
      <bdi>{request.reason}</bdi>
    </p>
    {request.decisionNote === undefined || request.decisionNote === '' ? null : (
      <p className="text-sm">
        {t('ui.attendance.hrNote')} <bdi>{request.decisionNote}</bdi>
      </p>
    )}
    {request.state === 'requested' ? (
      <form action={withdrawPunchFix} className="flex justify-end">
        <input type="hidden" name="lang" value={language} />
        <input type="hidden" name="correctionId" value={request.correctionId} />
        <input type="hidden" name="version" value={String(request.version)} />
        <Button type="submit" variant="outline" size="sm">
          {t('ui.attendance.withdraw')}
        </Button>
      </form>
    ) : null}
  </li>
);
