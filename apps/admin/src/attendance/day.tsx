import type { ReactNode } from 'react';
import type { AttendanceDayView, AttendanceExceptionView } from '@work/attendance/contracts';
import type { EmploymentView } from '@work/employment/contracts';

import {
  AttendanceSection,
  Cell,
  Clear,
  Duration,
  Fact,
  Facts,
  Isolated,
  Reference,
  Row,
  Rows,
  Term,
  Verdict,
  type AttendanceProps,
} from './frame';
import { count, instant, minutes, reference } from './exact';
import { nameIn, type Language } from './locale';
import { EXCEPTION_STATE_TONE, LEAVE_TONE, SEVERITY_TONE } from './tones';

/**
 * One attendance day, opened.
 *
 * Until this route existed the product could list an attendance day and never examine one: there
 * was no way to see which punches produced a figure, what the domain flagged about it, or whether
 * a correction was outstanding. A day whose row does not open is a report.
 *
 * **One read answers it.** `attendance.read-day` returns the day, its events — superseded included
 * — and its exceptions together, from one moment. Rebuilding that from three list requests would be
 * three permission outcomes and three moments assembled into a page claiming to describe one day.
 *
 * **The day is the subject, and its subject is a pair.** An attendance day is addressed by
 * `(employmentId, attendanceDate)`, which is what the contract takes and what the route carries.
 *
 * **Nothing here computes.** Expected against worked is two published figures side by side, not a
 * comparison. Lateness is an exception the module raised, carrying its own minutes and its own
 * severity and its own sentence in both languages.
 */

export interface DayProps extends AttendanceProps {
  readonly language: Language;
  /** The day's own zone, which its clock times are shown in. The company's when absent. */
  readonly zone?: string | undefined;
}

/** What the day says about itself and who it belongs to. */
export const DayIdentity = ({
  t,
  language,
  attendanceDay,
  employment,
  positionTitle,
}: DayProps & {
  readonly attendanceDay: AttendanceDayView;
  readonly employment: EmploymentView | undefined;
  /** The position held on the day, by its title (owner test 20 Dec 2026: no identifiers). */
  readonly positionTitle?: string | undefined;
}): ReactNode => {
  const name =
    employment?.personName === undefined
      ? undefined
      : nameIn(employment.personName as { en: string; ar: string }, language);
  return (
    <Facts>
      <Fact
        label={t('attendance.label.employee')}
        value={
          name === undefined ? (
            t('admin.label.notResolved')
          ) : employment === undefined ? (
            name
          ) : (
            <a
              className="font-semibold underline underline-offset-4"
              href={`/people/${encodeURIComponent(employment.personId)}?lang=${language}`}
            >
              {name}
            </a>
          )
        }
      />
      <Fact
        label={t('attendance.label.employeeNumber')}
        value={<Isolated>{employment?.employmentNumber ?? '—'}</Isolated>}
      />
      <Fact label={t('attendance.label.position')} value={positionTitle ?? '—'} />
      <Fact
        label={t('attendance.label.dayKind')}
        value={<Term t={t} group="dayKind" value={attendanceDay.dayKind} tone="muted" />}
      />
      <Fact
        label={t('attendance.label.leaveState')}
        value={
          <Term
            t={t}
            group="leave"
            value={attendanceDay.leaveState}
            tone={LEAVE_TONE[attendanceDay.leaveState]}
          />
        }
      />
    </Facts>
  );
};

/** The recorded durations, in the order the page lists them: label key, then the view's field. */
const RECORDED_DURATIONS = [
  ['workedMinutes', 'workedMinutes'],
  ['rawWorkedMinutes', 'rawWorkedMinutes'],
  ['nightMinutes', 'nightMinutes'],
  ['regularCandidate', 'regularCandidateMinutes'],
  ['overtimeMinutes', 'overtimeCandidateMinutes'],
  ['absenceMinutes', 'absenceMinutes'],
  ['unpaidBreak', 'unpaidMinutes'],
  ['breakTaken', 'breakMinutesTaken'],
  ['paidBreak', 'paidBreakMinutes'],
  ['leaveMinutes', 'leaveMinutes'],
] as const satisfies readonly (readonly [string, keyof AttendanceDayView])[];

/** What was expected of the day, beside what the module recorded. Two published sets, not a sum. */
export const DayFigures = ({
  t,
  language,
  attendanceDay,
}: DayProps & { readonly attendanceDay: AttendanceDayView }): ReactNode => (
  <AttendanceSection title={t('attendance.label.dayFigures')}>
    <Facts>
      <Fact
        label={t('attendance.label.expectedStart')}
        value={
          <Isolated>
            {instant(attendanceDay.expectedStartAt, language, attendanceDay.zone)}
          </Isolated>
        }
      />
      <Fact
        label={t('attendance.label.expectedEnd')}
        value={
          <Isolated>{instant(attendanceDay.expectedEndAt, language, attendanceDay.zone)}</Isolated>
        }
      />
      <Fact
        label={t('attendance.label.expectedMinutes')}
        value={<Duration>{minutes(t, attendanceDay.expectedMinutes)}</Duration>}
      />
      <Fact
        label={t('attendance.label.firstIn')}
        value={
          <Isolated>{instant(attendanceDay.firstInAt, language, attendanceDay.zone)}</Isolated>
        }
      />
      <Fact
        label={t('attendance.label.lastOut')}
        value={
          <Isolated>{instant(attendanceDay.lastOutAt, language, attendanceDay.zone)}</Isolated>
        }
      />
      {RECORDED_DURATIONS.map(([label, field]) => (
        <Fact
          key={label}
          label={t(`attendance.label.${label}`)}
          value={<Duration>{minutes(t, attendanceDay[field])}</Duration>}
        />
      ))}
    </Facts>
  </AttendanceSection>
);

/**
 * How the figure was reached and who signed it off, in plain lines (owner test 20 Dec 2026: no
 * digests, version numbers or dashes; "Not yet" where something has not happened).
 */
export const DayProvenance = ({
  t,
  language,
  attendanceDay,
  approverName,
}: DayProps & {
  readonly attendanceDay: AttendanceDayView;
  /** Who approved the day, by name, when the page could name them. */
  readonly approverName?: string | undefined;
}): ReactNode => {
  const when = (value: Date | string | undefined): string =>
    instant(value, language, attendanceDay.zone);
  const approved =
    attendanceDay.approvedAt === undefined
      ? t('attendance.label.notYet')
      : approverName === undefined
        ? t('attendance.label.approvedOn').replace('{when}', when(attendanceDay.approvedAt))
        : t('attendance.label.approvedByOn')
            .replace('{name}', approverName)
            .replace('{when}', when(attendanceDay.approvedAt));
  return (
    <AttendanceSection title={t('attendance.label.provenance')}>
      <Facts>
        <Fact
          label={t('attendance.label.workedOutAt')}
          value={
            <Isolated>
              {attendanceDay.calculatedAt === undefined
                ? t('attendance.label.notYet')
                : when(attendanceDay.calculatedAt)}
            </Isolated>
          }
        />
        <Fact label={t('attendance.label.approvedState')} value={<Isolated>{approved}</Isolated>} />
        <Fact
          label={t('attendance.label.lockedState')}
          value={
            <Isolated>
              {attendanceDay.lockedAt === undefined
                ? t('attendance.label.lockedNotYet')
                : when(attendanceDay.lockedAt)}
            </Isolated>
          }
        />
        <Fact
          label={t('attendance.label.changedSince')}
          value={
            <Isolated>
              {attendanceDay.inputsChangedAt === undefined
                ? t('attendance.label.no')
                : t('attendance.label.changedOn').replace(
                    '{when}',
                    when(attendanceDay.inputsChangedAt),
                  )}
            </Isolated>
          }
        />
      </Facts>
    </AttendanceSection>
  );
};

/**
 * What the module flagged about this day.
 *
 * Each row is the domain's own sentence, its own severity and its own minutes. Nothing here decides
 * that somebody was late, by how much, or how serious it is.
 */
export const ExceptionsSection = ({
  t,
  exceptions,
}: AttendanceProps & { readonly exceptions: readonly AttendanceExceptionView[] }): ReactNode => {
  const title = t('attendance.label.exceptions');

  if (exceptions.length === 0) {
    return <Clear t={t} title={title} message="attendance.label.noExceptions" />;
  }

  return (
    <AttendanceSection title={title} description={<Isolated>{count(exceptions.length)}</Isolated>}>
      <Rows
        headings={[
          t('attendance.label.flag'),
          t('attendance.label.severity'),
          t('attendance.label.state'),
          t('attendance.label.minutesColumn'),
          t('attendance.label.reason'),
        ]}
        numeric={[3]}
      >
        {exceptions.map((exception) => (
          <Row key={exception.exceptionId}>
            <Cell>
              <Verdict t={t} kind={exception.kind} />
            </Cell>
            <Cell>
              <Term
                t={t}
                group="severity"
                value={exception.severity}
                tone={SEVERITY_TONE[exception.severity]}
              />
            </Cell>
            <Cell>
              <Term
                t={t}
                group="exceptionState"
                value={exception.state}
                tone={EXCEPTION_STATE_TONE[exception.state]}
              />
            </Cell>
            <Cell numeric>
              <Duration>{minutes(t, exception.minutes)}</Duration>
            </Cell>
            <Cell>
              <Reference value={reference(exception.resolutionReasonCode)} />
            </Cell>
          </Row>
        ))}
      </Rows>
    </AttendanceSection>
  );
};
