import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { AttendanceExceptionView, CorrectionView } from '@work/attendance/contracts';

import { apiRead } from '../shell/api-request';
import type { JobPerson } from '../shell/choices';
import { SelectInput, TextAreaInput } from '../shell/form-kit';
import { positionOf, type PagePosition } from '../shell/page-numbers';
import { holds, type SessionProfile } from '../shell/session-profile';
import { PanelCancel, SidePanel } from '../shell/side-panel';

import { correctPunchDirectly } from './actions';
import { COMPANY_ZONE } from './exact';
import { FIX_KINDS } from './exception-controls';
import { ExceptionsView, loadExceptionsList, type ExceptionsList } from './exceptions-view';
import type { AttendanceProps } from './frame';
import type { Language } from './locale';
import { PersonCell } from './overview-people';
import { wallTimeOf } from './punch-time';
import { dayHref } from './register';
import {
  DateRange,
  Choose,
  FilterRow,
  filtersFrom,
  Head,
  ListPanel,
  pageNumberOf,
  personOptions,
  Pill,
  RowButton,
  viewHref,
  type Parameter,
} from './view-frame';

/**
 * Attendance > To fix (owner test 20 Dec 2026: "why is it under exceptions? isn't it need fix?").
 *
 * Only what needs HR to act: a missing arrival or departure, a break never ended, a punch that
 * makes no sense, employees' own fix requests, and fingerprint punches that matched nobody. Each
 * missing punch is fixed in a side panel on this page; the day is worked out again at once, so the
 * row disappears as soon as the fix is saved.
 *
 * Late arrivals, early departures, overtime and absences are not a to-do: they are marks on the
 * day, listed under "Marks" with their own filters, and in the reports.
 */

const SIZE = 10;
const FILTERS = ['fromDate', 'toDate', 'employmentId'] as const;
const REASONS = ['forgot-punch', 'device-fault', 'wrong-time', 'other'] as const;

interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total: number;
}

interface Unmatched {
  readonly id: string;
  readonly number: string;
  readonly nameOnDevice?: string;
  readonly punches: number;
}

export interface ToFixList {
  readonly part: 'fix' | 'marks';
  readonly filters: Readonly<Record<string, string>>;
  readonly items: readonly AttendanceExceptionView[] | undefined;
  readonly position: PagePosition | undefined;
  readonly requests: readonly CorrectionView[];
  readonly requestsTotal: number;
  readonly unmatched: readonly Unmatched[];
  readonly marks: ExceptionsList | undefined;
}

export const loadToFix = async (
  parameter: Parameter,
  profile: SessionProfile | undefined,
): Promise<ToFixList> => {
  const part = parameter('part') === 'marks' ? 'marks' : 'fix';
  if (part === 'marks') {
    return {
      part,
      filters: {},
      items: [],
      position: undefined,
      requests: [],
      requestsTotal: 0,
      unmatched: [],
      marks: await loadExceptionsList(parameter),
    };
  }
  const filters = filtersFrom(parameter, FILTERS);
  const page = pageNumberOf(parameter('page'));
  const query = new URLSearchParams({
    ...filters,
    state: 'open',
    kind: FIX_KINDS.join(','),
    page: String(page),
    size: String(SIZE),
  });
  const [found, requests, fingerprint] = await Promise.all([
    apiRead<Paged<AttendanceExceptionView>>(`/attendance/exceptions?${query.toString()}`),
    apiRead<Paged<CorrectionView>>('/attendance/corrections?state=requested&page=1&size=5'),
    holds(profile, 'attendance.policy.manage')
      ? apiRead<{ readonly unmatched: readonly Unmatched[] }>('/attendance/fingerprint')
      : Promise.resolve(undefined),
  ]);
  return {
    part,
    filters,
    items: found?.items,
    position: found === undefined ? undefined : positionOf(page, SIZE, found.total),
    requests: requests?.items ?? [],
    requestsTotal: requests?.total ?? 0,
    unmatched: (fingerprint?.unmatched ?? []).filter((row) => row.punches > 0),
    marks: undefined,
  };
};

/** "Clock in at 17:00 has no clock out": the problem in one sentence, with the punch's time. */
const sentence = (t: (key: string) => string, item: AttendanceExceptionView): string => {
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

/** Fix in a side panel: add the missing punch, or take out the stray one. */
const FixPanel = ({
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
  const adds = MISSING[item.kind];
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

const PartSwitch = ({
  t,
  language,
  current,
}: AttendanceProps & { readonly language: Language; readonly current: 'fix' | 'marks' }) => (
  <nav className="flex gap-2" aria-label={t('admin.toFix.parts')}>
    {(['fix', 'marks'] as const).map((part) => (
      <a
        key={part}
        href={viewHref('exceptions', language, part === 'marks' ? { part } : {}, 1)}
        aria-current={part === current ? 'page' : undefined}
        className={`rounded-lg px-4 py-2 text-sm font-semibold ${
          part === current ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent'
        }`}
      >
        {t(`admin.toFix.part.${part}`)}
      </a>
    ))}
  </nav>
);

const FixTable = ({
  t,
  language,
  jobs,
  list,
  canFix,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly list: ToFixList;
  readonly canFix: boolean;
}): ReactNode => {
  const back = viewHref('exceptions', language, list.filters, 1);
  return (
    <ListPanel
      t={t}
      language={language}
      position={list.position}
      href={(page) => viewHref('exceptions', language, list.filters, page)}
      empty={
        list.items === undefined
          ? t('admin.attendanceOverview.listUnavailable')
          : list.items.length === 0
            ? t('admin.toFix.nothing')
            : undefined
      }
    >
      <table className="w-full min-w-[44rem] border-collapse text-sm">
        <Head
          labels={[
            t('admin.attendanceList.column.employee'),
            t('admin.attendanceList.column.date'),
            t('admin.toFix.whatsWrong'),
            '',
          ]}
        />
        <tbody>
          {(list.items ?? []).map((item) => {
            const job = jobs.get(item.employmentId);
            return (
              <tr key={item.exceptionId} className="border-t border-border align-middle">
                <td className="px-3 py-3">
                  <PersonCell job={job} employmentId={item.employmentId} />
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <bdi>{item.attendanceDate}</bdi>
                </td>
                <td className="px-3 py-3">
                  <Pill tone="red" icon="alert">
                    {sentence(t, item)}
                  </Pill>
                </td>
                <td className="px-3 py-3 text-end">
                  {canFix ? (
                    <FixPanel
                      t={t}
                      language={language}
                      item={item}
                      who={job?.name ?? job?.number ?? ''}
                      back={back}
                    />
                  ) : (
                    <RowButton
                      href={dayHref(item.employmentId, item.attendanceDate, language)}
                      label={t('admin.attendanceList.review')}
                      strong
                    />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ListPanel>
  );
};

/** Employees' own fix requests, and fingerprint numbers that matched nobody. */
const AlsoToFix = ({
  t,
  language,
  jobs,
  list,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly list: ToFixList;
}): ReactNode => (
  <aside className="flex flex-col gap-4">
    <section className="work-panel flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-lg font-bold">
        {t('admin.toFix.requests')} ({list.requestsTotal})
      </h2>
      {list.requests.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('admin.toFix.noRequests')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.requests.map((request) => (
            <li key={request.correctionId} className="flex items-center justify-between gap-2">
              <PersonCell
                job={jobs.get(request.employmentId)}
                employmentId={request.employmentId}
              />
              <RowButton
                href={dayHref(request.employmentId, request.attendanceDate, language)}
                label={t('admin.attendanceList.review')}
                strong
              />
            </li>
          ))}
        </ul>
      )}
      <a
        href={viewHref('corrections', language, { state: 'requested' }, 1)}
        className="text-sm font-semibold text-primary"
      >
        {t('admin.toFix.allRequests')} →
      </a>
    </section>
    {list.unmatched.length === 0 ? null : (
      <section className="work-panel flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-lg font-bold">{t('admin.toFix.unmatched')}</h2>
        <p className="text-sm text-muted-foreground">{t('admin.toFix.unmatchedLead')}</p>
        <ul className="flex flex-col gap-2 text-sm">
          {list.unmatched.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-2">
              <span>
                <bdi className="font-mono">{row.number}</bdi>
                {row.nameOnDevice === undefined ? '' : ` · ${row.nameOnDevice}`}
              </span>
              <Pill tone="amber">
                <bdi>{row.punches}</bdi>
              </Pill>
            </li>
          ))}
        </ul>
        <a
          href={`/attendance?view=devices&lang=${language}#unmatched`}
          className="text-sm font-semibold text-primary"
        >
          {t('admin.toFix.setNumbers')} →
        </a>
      </section>
    )}
  </aside>
);

export const ToFixView = ({
  t,
  language,
  jobs,
  list,
  canFix,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly list: ToFixList;
  readonly canFix: boolean;
}): ReactNode => (
  <>
    <PartSwitch t={t} language={language} current={list.part} />
    {list.part === 'marks' && list.marks !== undefined ? (
      <>
        <p className="text-sm text-muted-foreground">{t('admin.toFix.marksLead')}</p>
        <ExceptionsView t={t} language={language} jobs={jobs} list={list.marks} />
      </>
    ) : (
      <>
        <FilterRow t={t} view="exceptions" language={language}>
          <DateRange t={t} from={list.filters['fromDate']} to={list.filters['toDate']} />
          <Choose
            t={t}
            name="employmentId"
            label={t('admin.attendanceList.employee')}
            value={list.filters['employmentId']}
            icon="users"
            options={personOptions(jobs)}
          />
        </FilterRow>
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <FixTable {...{ t, language, jobs, list, canFix }} />
          <AlsoToFix {...{ t, language, jobs, list }} />
        </div>
      </>
    )}
  </>
);
