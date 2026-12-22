import type { ReactNode } from 'react';
import { TD } from '@munaxa/ui';
import type { CorrectionView, TimeEventView } from '@work/attendance/contracts';

import {
  AttendanceSection,
  Cell,
  JobCell,
  Clear,
  Duration,
  Isolated,
  Reference,
  Refused,
  Row,
  Rows,
  Term,
  When,
  shownOf,
} from './frame';
import { count, day, instant, reasonText, reference } from './exact';
import { JobName } from '../shell/job-name';
import type { JobPerson } from '../shell/choices';
import { CORRECTION_TONE } from './tones';
import type { DayProps } from './day';
import type { Language } from './locale';
import type { Listing } from './api';

/**
 * The punches behind a day's figures, and the corrections raised against it.
 *
 * Apart from `day.tsx` because a screen file's budget is four hundred lines, and because these two
 * are the day's *evidence* where the rest of that file is the day's *verdict*. Reviewing them
 * together is what makes a corrected day auditable.
 */

/**
 * Which punches a correction replaced, read from the day's own snapshot.
 *
 * The contract states the relation from one end only: a *superseding* event carries
 * `supersedesEventId`. The event it replaced carries no mark of its own — and the module returns
 * both, deliberately, "so that somebody reviewing a corrected day sees what was originally
 * captured".
 *
 * So the relation is read from both ends within one snapshot, which is complete by construction:
 * `forDay` returns every event on the day. This is the server's own relation rendered in the
 * direction it was not published in — **not a rule about which punch wins**. Nothing here decides
 * that; the domain already did, by writing the replacement.
 */
export const replacedIn = (events: readonly TimeEventView[]): ReadonlyMap<string, string> =>
  new Map(
    events
      .filter((event) => event.supersedesEventId !== undefined)
      .map((event) => [event.supersedesEventId as string, event.eventId]),
  );

const EVENT_HEADINGS = [
  'attendance.label.occurredAt',
  'attendance.label.kind',
  'attendance.label.source',
  'attendance.label.eventState',
  'attendance.label.receivedAt',
  'attendance.label.clockSkew',
  'attendance.label.device',
] as const;

/** A punch's wall-clock time in the day's zone, such as 09:28. */
const clockTime = (value: Date | string, language: Language, zone: string | undefined): string => {
  try {
    return new Date(value).toLocaleTimeString(language === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      ...(zone === undefined ? {} : { timeZone: zone }),
    });
  } catch {
    return new Date(value).toISOString().slice(11, 16);
  }
};

/** Which punch replaced this one, or which it replaced, by kind and time. */
const Linked = ({
  t,
  language,
  zone,
  replacedBy,
  replaces,
}: Pick<DayProps, 't' | 'language' | 'zone'> & {
  readonly replacedBy: TimeEventView | undefined;
  readonly replaces: TimeEventView | undefined;
}): ReactNode => (
  <Cell>
    {/* Owner test 20 Dec 2026: the linked punch by its kind and time, never its identifier. */}
    {replacedBy === undefined ? (
      <span className="text-sm text-muted-foreground">{t('attendance.label.current')}</span>
    ) : (
      <span className="text-sm text-muted-foreground">
        {t('attendance.label.replacedByPunch')
          .replace(
            '{source}',
            t(
              replacedBy.source === 'correction' || replacedBy.source === 'manual'
                ? 'attendance.label.replacedByHr'
                : 'attendance.label.replacedByOther',
            ),
          )
          .replace('{time}', clockTime(replacedBy.occurredAt, language, zone))}
      </span>
    )}
    {replaces === undefined ? undefined : (
      <span className="block text-xs text-muted-foreground">
        {t('attendance.label.replacesPunch')
          .replace('{time}', clockTime(replaces.occurredAt, language, zone))
          .replace('{kind}', t(`attendance.event.${replaces.kind}`).toLowerCase())}
      </span>
    )}
  </Cell>
);

const EventRow = ({
  t,
  language,
  zone,
  event,
  replacedBy,
  replaces,
}: DayProps & {
  readonly event: TimeEventView;
  /** The punch that replaced this one, when a correction did. */
  readonly replacedBy: TimeEventView | undefined;
  /** The punch this one replaced, when it is a correction. */
  readonly replaces: TimeEventView | undefined;
}): ReactNode => (
  <Row>
    <When>
      <Isolated>{instant(event.occurredAt, language, zone)}</Isolated>
    </When>
    <Cell>
      <span className="flex flex-wrap gap-1">
        <Term t={t} group="event" value={event.kind} tone="muted" />
        {/* What the punch was for, from the app (owner ask, 6 Dec 2026). */}
        {event.purpose === undefined ? undefined : (
          <Term t={t} group="purpose" value={event.purpose} tone="muted" />
        )}
      </span>
    </Cell>
    <Cell>
      <Term t={t} group="source" value={event.source} tone="muted" />
    </Cell>
    <Linked {...{ t, language, zone, replacedBy, replaces }} />
    <When>
      <Isolated>{instant(event.receivedAt, language, zone)}</Isolated>
    </When>
    <Cell numeric>
      <Duration>
        {t('attendance.label.seconds').replace('{seconds}', count(event.clockSkewSeconds))}
      </Duration>
    </Cell>
    <Cell>
      <Reference value={reference(event.deviceReference)} />
      {/* A fingerprint punch names its site, not "Captured offline" (owner, 22 Dec 2026). */}
      {event.siteName !== undefined ? (
        <span className="ms-1 text-xs text-muted-foreground">
          <bdi>{event.siteName}</bdi>
        </span>
      ) : event.capturedOffline ? (
        <span className="ms-1 text-xs text-muted-foreground">
          {t('attendance.label.capturedOffline')}
        </span>
      ) : undefined}
    </Cell>
  </Row>
);

/**
 * The punches behind the figures.
 *
 * `attendance.event.read` is a separate permission from reading the day, so a caller may hold the
 * day and not these. The day read carries them together — the module's own composite — which means
 * an absent list here is an absent day, not a refused punch list; the section says so rather than
 * claiming nobody clocked in.
 */
export const EventsSection = ({
  t,
  language,
  zone,
  events,
}: DayProps & { readonly events: readonly TimeEventView[] }): ReactNode => {
  const title = t('attendance.label.punches');

  if (events.length === 0) {
    return <Clear t={t} title={title} message="attendance.label.noPunches" />;
  }
  const replaced = replacedIn(events);
  const byId = new Map(events.map((event) => [event.eventId, event]));
  const eventOf = (id: string | undefined): TimeEventView | undefined =>
    id === undefined ? undefined : byId.get(id);

  return (
    <AttendanceSection title={title} description={<Isolated>{count(events.length)}</Isolated>}>
      <Rows headings={EVENT_HEADINGS.map(t)} numeric={[5]}>
        {events.map((event) => (
          <EventRow
            key={event.eventId}
            t={t}
            language={language}
            zone={zone}
            event={event}
            replacedBy={eventOf(replaced.get(event.eventId))}
            replaces={eventOf(event.supersedesEventId)}
          />
        ))}
      </Rows>
    </AttendanceSection>
  );
};

/** A table cell aligned to the top, so rows of different heights still read as one line. */
const Top = ({
  children,
  nowrap = false,
}: {
  readonly children: ReactNode;
  readonly nowrap?: boolean;
}): ReactNode => (
  <TD className={nowrap ? 'whitespace-nowrap align-top' : 'align-top'}>{children}</TD>
);

/**
 * Who asked or decided, by name and employee number (owner test, 13 Dec 2026: the day page showed
 * "user:<id>"). A system process or somebody the reader may not see is said plainly, never shown as
 * an identifier.
 */
const PersonText = ({
  t,
  value,
  actors,
}: {
  readonly t: (key: string) => string;
  readonly value: string | undefined;
  readonly actors: ReadonlyMap<string, JobPerson> | undefined;
}): ReactNode => {
  if (value === undefined) return <span className="text-sm">{reference(undefined)}</span>;
  const job = actors?.get(value);
  if (job !== undefined) return <JobName job={job} employmentId={job.employmentId} />;
  return (
    <span className="text-sm text-muted-foreground">
      {value.startsWith('user:') ? t('admin.people.someoneElse') : t('admin.people.system')}
    </span>
  );
};

const CorrectionRow = ({
  t,
  language,
  zone,
  jobs,
  actors,
  correction,
}: DayProps & {
  readonly correction: CorrectionView;
  readonly actors: ReadonlyMap<string, JobPerson> | undefined;
}): ReactNode => (
  // Owner test 9 Dec "align the correction view": seven columns, every cell starting at the
  // top, what was asked (kind and time) and why (reason and the person's words) each kept
  // in one cell, and people as names rather than identifiers (named after render).
  <Row>
    <Top nowrap>
      <Isolated>{day(correction.attendanceDate)}</Isolated>
    </Top>
    <JobCell jobs={jobs} employmentId={correction.employmentId} />
    <Top nowrap>
      <span className="flex flex-col gap-1">
        <Term t={t} group="correction" value={correction.kind} tone="muted" />
        <span className="text-xs text-muted-foreground">
          <Isolated>{instant(correction.proposedOccurredAt, language, zone)}</Isolated>
        </span>
      </span>
    </Top>
    <Top>
      <span className="flex min-w-48 max-w-80 flex-col gap-1">
        <span className="text-sm">
          <Isolated>{reasonText(t, correction.reasonCode)}</Isolated>
        </span>
        {correction.justification === undefined || correction.justification === '' ? null : (
          <span className="text-xs text-muted-foreground">
            <bdi>{correction.justification}</bdi>
          </span>
        )}
      </span>
    </Top>
    <Top nowrap>
      <Term
        t={t}
        group="correctionState"
        value={correction.state}
        tone={CORRECTION_TONE[correction.state]}
      />
    </Top>
    <Top nowrap>
      <PersonText t={t} value={correction.requestedBy} actors={actors} />
    </Top>
    <Top nowrap>
      <PersonText t={t} value={correction.decidedBy} actors={actors} />
    </Top>
  </Row>
);

const CORRECTION_HEADINGS = [
  'attendance.label.date',
  'attendance.label.employment',
  'attendance.label.kind',
  'attendance.label.reason',
  'attendance.label.state',
  'attendance.label.requestedBy',
  'attendance.label.decidedBy',
] as const;

/**
 * What somebody asked to change about the attendance record.
 *
 * A correction is a *request* with its own lifecycle, and requesting one is a different permission
 * from deciding it — the domain additionally refuses self-approval. The screen shows the state and
 * who acted; it offers no way to decide one, because that is a write.
 *
 * The justification is the requester's own words and is isolated so its own language decides its
 * direction: an English sentence in an Arabic table otherwise loses its full stop to the front.
 *
 * **The same section serves both screens.** On the register it is every outstanding correction
 * across the tenant; on a day it is that day's corrections only (owner test 16 Dec 2026: the day
 * used to list the person's first fifty corrections from every date, with no pages), with a link
 * to all of the person's corrections on Attendance > Corrections, which has filters and pages.
 */
export const CorrectionsSection = ({
  t,
  language,
  zone,
  jobs,
  corrections,
  actors,
  allHref,
}: DayProps & {
  readonly corrections: Listing<CorrectionView> | undefined;
  readonly actors?: ReadonlyMap<string, JobPerson>;
  /** On a day: where all of this person's corrections are listed, with filters and pages. */
  readonly allHref?: string;
}): ReactNode => {
  const title = t('attendance.label.corrections');

  if (corrections === undefined) return <Refused t={t} title={title} />;
  const all =
    allHref === undefined ? undefined : (
      <a href={allHref} className="text-sm font-medium text-primary hover:underline">
        {t('attendance.label.allCorrectionsOfPerson')}
      </a>
    );
  if (corrections.items.length === 0) {
    return (
      <>
        <Clear
          t={t}
          title={title}
          message={
            allHref === undefined
              ? 'attendance.label.noCorrections'
              : 'attendance.label.noCorrectionsOnDay'
          }
        />
        {all}
      </>
    );
  }

  return (
    <AttendanceSection title={title} description={shownOf(corrections)}>
      <Rows headings={CORRECTION_HEADINGS.map(t)}>
        {corrections.items.map((correction) => (
          <CorrectionRow
            key={correction.correctionId}
            t={t}
            language={language}
            zone={zone}
            jobs={jobs}
            actors={actors}
            correction={correction}
          />
        ))}
      </Rows>
      {all}
    </AttendanceSection>
  );
};
