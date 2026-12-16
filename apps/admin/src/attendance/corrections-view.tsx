import type { ReactNode } from 'react';
import type { CorrectionView } from '@work/attendance/contracts';

import { actorJobs } from '../shell/actors';
import { apiRead } from '../shell/api-request';
import type { JobPerson } from '../shell/choices';
import { positionOf, type PagePosition } from '../shell/page-numbers';

import { reasonText, reference } from './exact';
import { CorrectionDecision } from './correction-decision';
import { Isolated, type AttendanceProps } from './frame';
import type { Language } from './locale';
import { loadFixPage, type FixPage } from './overview-data';
import { FixThese } from './overview-fix';
import { PersonCell } from './overview-people';
import { dayHref } from './register';
import {
  Choose,
  DateRange,
  FilterRow,
  filtersFrom,
  Head,
  ListPanel,
  pageNumberOf,
  personOptions,
  Pill,
  RowActions,
  viewHref,
  type Parameter,
  type PillTone,
} from './view-frame';

/**
 * Attendance > Corrections (owner mockup, 10 Dec 2026): every change asked for or made to the
 * attendance record, filtered by the day it concerns (from and to), person, state and kind, ten a
 * page with page numbers, and the open exceptions under it as "Fix these".
 *
 * A requested correction carries a filled Review button, the others View; both open the person's
 * day, where the correction is decided. The date range was added after the owner's test on 16 Dec
 * 2026; the mockup's reason filter and Excel button are still left out (no corrections export
 * yet). Who asked and who decided are named, never shown as identifiers.
 */

const SIZE = 10;
const FILTERS = ['fromDate', 'toDate', 'employmentId', 'state', 'kind'] as const;
const STATES = ['requested', 'approved', 'rejected', 'applied', 'withdrawn'] as const;
const KINDS = [
  'add_event',
  'amend_event',
  'remove_event',
  'manual_day',
  'overtime',
  'shift_swap',
  'off_site',
] as const;

const STATE_TONE: Readonly<Record<string, PillTone>> = {
  requested: 'amber',
  approved: 'sky',
  rejected: 'red',
  applied: 'green',
  withdrawn: 'muted',
};

const KIND_TONE: Readonly<Record<string, PillTone>> = {
  add_event: 'lavender',
  amend_event: 'sky',
  remove_event: 'red',
  manual_day: 'amber',
};

interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total: number;
}

export interface CorrectionsList {
  readonly filters: Readonly<Record<string, string>>;
  readonly items: readonly CorrectionView[] | undefined;
  readonly position: PagePosition | undefined;
  readonly actors: ReadonlyMap<string, JobPerson>;
  readonly fix: FixPage | undefined;
  readonly fixPage: number;
}

export const loadCorrectionsList = async (
  parameter: Parameter,
  jobs: ReadonlyMap<string, JobPerson>,
  language: Language,
): Promise<CorrectionsList> => {
  const filters = filtersFrom(parameter, FILTERS);
  const page = pageNumberOf(parameter('page'));
  const fixPage = pageNumberOf(parameter('fixPage'));
  const query = new URLSearchParams({ ...filters, page: String(page), size: String(SIZE) });
  const [found, fix] = await Promise.all([
    apiRead<Paged<CorrectionView>>(`/attendance/corrections?${query.toString()}`),
    loadFixPage(fixPage),
  ]);
  const actors = await actorJobs(
    (found?.items ?? []).flatMap((item) => [item.requestedBy, item.decidedBy]),
    jobs,
    language,
  );
  return {
    filters,
    items: found?.items,
    position: found === undefined ? undefined : positionOf(page, SIZE, found.total),
    actors,
    fix,
    fixPage,
  };
};

/** Who asked or decided, by name and employee number; a dash when nobody has yet. */
const Actor = ({
  actor,
  actors,
}: {
  readonly actor: string | undefined;
  readonly actors: ReadonlyMap<string, JobPerson>;
}): ReactNode => {
  if (actor === undefined) return <span className="text-muted-foreground">—</span>;
  const job = actors.get(actor);
  if (job === undefined)
    return <span className="text-muted-foreground">{reference(undefined)}</span>;
  return (
    <span className="flex flex-col">
      <span>{job.name ?? <bdi>{job.number}</bdi>}</span>
      {job.name === undefined || job.number === '' ? null : (
        <bdi className="text-xs text-muted-foreground">{job.number}</bdi>
      )}
    </span>
  );
};

const CorrectionFilters = ({
  t,
  language,
  jobs,
  filters,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly filters: Readonly<Record<string, string>>;
}): ReactNode => (
  <FilterRow t={t} view="corrections" language={language}>
    <DateRange t={t} from={filters['fromDate']} to={filters['toDate']} />
    <Choose
      t={t}
      name="employmentId"
      label={t('admin.attendanceList.employee')}
      value={filters['employmentId']}
      icon="users"
      options={personOptions(jobs)}
    />
    <Choose
      t={t}
      name="state"
      label={t('admin.attendanceList.column.state')}
      value={filters['state']}
      icon="layers"
      options={STATES.map((value) => ({ value, label: t(`attendance.correctionState.${value}`) }))}
    />
    <Choose
      t={t}
      name="kind"
      label={t('admin.attendanceList.column.kind')}
      value={filters['kind']}
      icon="tag"
      options={KINDS.map((value) => ({ value, label: t(`attendance.correction.${value}`) }))}
    />
  </FilterRow>
);

/** Why: the reason, and the person's own words under it. */
const ReasonCell = ({
  t,
  correction,
}: {
  readonly t: (key: string) => string;
  readonly correction: CorrectionView;
}): ReactNode => (
  <td className="max-w-64 px-3 py-3">
    <span className="flex flex-col">
      <bdi>{reasonText(t, correction.reasonCode)}</bdi>
      {correction.justification === '' ? null : (
        <bdi className="text-xs text-muted-foreground">{correction.justification}</bdi>
      )}
    </span>
  </td>
);

/** Approve or reject in the row for an employee's waiting request; Review or View otherwise. */
const CorrectionActions = ({
  t,
  language,
  correction,
  canDecide,
  open,
  label,
}: AttendanceProps & {
  readonly language: Language;
  readonly correction: CorrectionView;
  readonly canDecide: boolean;
  readonly open: string;
  readonly label: string;
}): ReactNode => {
  const requested = correction.state === 'requested';
  return requested && canDecide ? (
    // An employee's own request (owner, 10 Dec 2026): HR approves or rejects it in the row.
    <td className="px-3 py-3">
      <CorrectionDecision
        correction={correction}
        language={language}
        back={viewHref('corrections', language, {}, 1)}
        canDecide
      />
    </td>
  ) : (
    <RowActions
      href={open}
      label={t(requested ? 'admin.attendanceList.review' : 'admin.attendanceList.view')}
      strong={requested}
      menuLabel={`${t('admin.attendanceList.actions')}: ${label}`}
      links={[
        { href: open, label: t('admin.attendanceOverview.open') },
        {
          href: viewHref('corrections', language, { employmentId: correction.employmentId }, 1),
          label: t('admin.attendanceList.onlyThisPerson'),
        },
      ]}
    />
  );
};

const CorrectionRow = ({
  t,
  language,
  jobs,
  actors,
  correction,
  canDecide,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly actors: ReadonlyMap<string, JobPerson>;
  readonly correction: CorrectionView;
  readonly canDecide: boolean;
}): ReactNode => {
  const job = jobs.get(correction.employmentId);
  const open = dayHref(correction.employmentId, correction.attendanceDate, language);
  return (
    <tr className="border-t border-border align-middle">
      <td className="px-3 py-3">
        <PersonCell job={job} employmentId={correction.employmentId} />
      </td>
      <td className="px-3 py-3 whitespace-nowrap">
        <Isolated>{correction.attendanceDate}</Isolated>
      </td>
      <td className="px-3 py-3">
        <Pill tone={KIND_TONE[correction.kind] ?? 'rose'}>
          {t(`attendance.correction.${correction.kind}`)}
        </Pill>
      </td>
      <ReasonCell t={t} correction={correction} />
      <td className="px-3 py-3">
        <Pill tone={STATE_TONE[correction.state] ?? 'muted'}>
          {t(`attendance.correctionState.${correction.state}`)}
        </Pill>
      </td>
      <td className="px-3 py-3">
        <Actor actor={correction.requestedBy} actors={actors} />
      </td>
      <td className="px-3 py-3">
        <Actor actor={correction.decidedBy} actors={actors} />
      </td>
      <CorrectionActions
        {...{ t, language, correction, canDecide, open }}
        label={job?.name ?? job?.number ?? ''}
      />
    </tr>
  );
};

const COLUMNS = [
  'employee',
  'date',
  'kind',
  'reason',
  'state',
  'requestedBy',
  'decidedBy',
] as const;

export const CorrectionsView = ({
  t,
  language,
  jobs,
  list,
  canDecide,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly list: CorrectionsList;
  /** Whether the reader holds `attendance.correct.approve`. */
  readonly canDecide: boolean;
}): ReactNode => (
  <>
    <CorrectionFilters t={t} language={language} jobs={jobs} filters={list.filters} />
    <ListPanel
      t={t}
      language={language}
      position={list.position}
      href={(page) => viewHref('corrections', language, list.filters, page)}
      empty={
        list.items === undefined
          ? t('admin.attendanceOverview.listUnavailable')
          : list.items.length === 0
            ? t('attendance.label.noCorrections')
            : undefined
      }
    >
      <table className="w-full min-w-[60rem] border-collapse text-sm">
        <Head
          labels={[...COLUMNS.map((column) => t(`admin.attendanceList.column.${column}`)), '']}
        />
        <tbody>
          {(list.items ?? []).map((correction) => (
            <CorrectionRow
              key={correction.correctionId}
              t={t}
              language={language}
              jobs={jobs}
              actors={list.actors}
              correction={correction}
              canDecide={canDecide}
            />
          ))}
        </tbody>
      </table>
    </ListPanel>
    <FixThese
      t={t}
      language={language}
      jobs={jobs}
      fix={list.fix}
      pageHref={(page) =>
        `${viewHref('corrections', language, { ...list.filters, ...(page > 1 ? { fixPage: String(page) } : {}) }, 1)}#fix-these`
      }
    />
  </>
);
