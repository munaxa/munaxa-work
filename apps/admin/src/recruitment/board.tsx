import type { ReactNode } from 'react';
import type { PipelineView, RequisitionView, VacancyView } from '@work/recruitment/contracts';

import { PersonName } from '../shell/job-name';
import { Pill, type PillTone } from '../shell/page-tabs';
import { StatBoard } from '../shell/stat-board';
import type { HiringForDisplay } from './api';
import {
  BOARD_COLUMNS,
  columnTotal,
  inPipeline,
  type BoardColumn,
  type HiringBoard,
} from './board-data';
import type { HiringProps } from './frame';
import { textIn, type Language } from './locale';

/**
 * Recruitment in the owner's approved look (14 Dec 2026): one big card for what waits on somebody,
 * white cards for the rest, the open jobs as one table, and the pipeline as a board of stages.
 */

interface BoardProps extends HiringProps {
  readonly language: Language;
}

const at = (language: Language, view: string): string =>
  `/recruitment?view=${view}&lang=${language}`;

const sum = (...values: readonly (number | undefined)[]): number | undefined =>
  values.some((value) => value === undefined)
    ? undefined
    : values.reduce<number>((total, value) => total + (value ?? 0), 0);

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const closingSoon = (vacancies: readonly VacancyView[], today: string): number =>
  vacancies.filter(
    (vacancy) =>
      vacancy.status === 'published' &&
      vacancy.closesOn !== undefined &&
      vacancy.closesOn >= today &&
      Date.parse(vacancy.closesOn) - Date.parse(today) <= WEEK_MS,
  ).length;

export const RecruitmentFigures = ({
  t,
  language,
  hiring,
  board,
  today,
}: BoardProps & {
  readonly hiring: HiringForDisplay;
  readonly board: HiringBoard;
  readonly today: string;
}): ReactNode => {
  const open = hiring.vacancies?.items.filter((vacancy) => vacancy.status === 'published');
  const soon = closingSoon(open ?? [], today);
  return (
    <StatBoard
      lead={{
        key: 'waiting',
        label: t('admin.hiring.board.waiting'),
        value: sum(columnTotal(board, 'received'), columnTotal(board, 'screening')),
        action: { label: t('admin.hiring.board.review'), href: at(language, 'pipeline') },
      }}
      figures={[
        {
          key: 'open',
          label: t('admin.hiring.board.openJobs'),
          value: open?.length,
          ...(soon > 0
            ? { hint: t('admin.hiring.board.closingSoon').replace('{count}', String(soon)) }
            : {}),
          href: at(language, 'jobs'),
        },
        {
          key: 'pipeline',
          label: t('admin.hiring.board.inPipeline'),
          value: inPipeline(board),
          hint: t('admin.hiring.board.acrossJobs'),
          href: at(language, 'pipeline'),
        },
        {
          key: 'offered',
          label: t('admin.hiring.board.offers'),
          value: columnTotal(board, 'offered'),
          hint: t('admin.hiring.board.offersHint'),
          href: at(language, 'pipeline'),
        },
        {
          key: 'hired',
          label: t('admin.hiring.board.hired'),
          value: columnTotal(board, 'hired'),
          hint: t('admin.hiring.board.hiredHint'),
          href: `/onboarding?lang=${language}`,
        },
      ]}
    />
  );
};

const STAGES = ['received', 'screening', 'shortlisted', 'interviewing', 'evaluated', 'offered'];

/** How far a job's pipeline has got: the furthest stage anybody is in, and how many are there. */
const furthest = (
  pipeline: PipelineView | undefined,
): { readonly status: string; readonly count: number; readonly share: number } | undefined => {
  if (pipeline === undefined) return undefined;
  for (let index = STAGES.length - 1; index >= 0; index -= 1) {
    const status = STAGES[index] ?? '';
    const count = pipeline.countsByStatus[status] ?? 0;
    if (count > 0) return { status, count, share: (index + 1) / STAGES.length };
  }
  return undefined;
};

const VACANCY_PILL: Readonly<Record<string, PillTone>> = {
  published: 'done',
  draft: 'neutral',
  closed: 'neutral',
};

export interface JobRow {
  readonly key: string;
  readonly title: string;
  readonly code: string;
  readonly requisition: RequisitionView | undefined;
  readonly vacancy: VacancyView | undefined;
  readonly pipeline: PipelineView | undefined;
}

/** Every job being filled: each advert, and each approved opening not advertised yet. */
export const jobRows = (hiring: HiringForDisplay, language: Language): readonly JobRow[] => {
  const requisitions = hiring.requisitions?.items ?? [];
  const vacancies = (hiring.vacancies?.items ?? []).filter((one) => one.status !== 'closed');
  const advertised = new Set(vacancies.map((one) => one.requisitionId));
  return [
    ...vacancies.map((vacancy) => {
      const requisition = requisitions.find((one) => one.requisitionId === vacancy.requisitionId);
      return {
        key: vacancy.vacancyId,
        title: textIn(vacancy.title, language),
        code: requisition?.requisitionNumber ?? '',
        requisition,
        vacancy,
        pipeline: hiring.pipelines?.find((one) => one.vacancy.vacancyId === vacancy.vacancyId)
          ?.pipeline,
      };
    }),
    ...requisitions
      .filter(
        (one) =>
          (one.status === 'approved' || one.status === 'open') &&
          !advertised.has(one.requisitionId),
      )
      .map((requisition) => ({
        key: requisition.requisitionId,
        title: requisition.requisitionNumber,
        code: requisition.requisitionNumber,
        requisition,
        vacancy: undefined,
        pipeline: undefined,
      })),
  ];
};

const PipelineCell = ({ t, row }: HiringProps & { readonly row: JobRow }): ReactNode => {
  if (row.vacancy === undefined) {
    return (
      <span className="text-xs text-muted-foreground">{t('admin.hiring.board.notAdvertised')}</span>
    );
  }
  const far = furthest(row.pipeline);
  if (far === undefined) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <span className="h-2 w-28 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span
          className="block h-full bg-primary"
          style={{ width: `${String(far.share * 100)}%` }}
        />
      </span>
      {t(`recruitment.status.application.${far.status}`)} <bdi>{far.count}</bdi>
    </span>
  );
};

const StatusCell = ({ t, row }: HiringProps & { readonly row: JobRow }): ReactNode =>
  row.vacancy === undefined ? (
    <Pill tone="approved">
      {t(`recruitment.status.requisition.${row.requisition?.status ?? 'approved'}`)}
    </Pill>
  ) : (
    <Pill tone={VACANCY_PILL[row.vacancy.status] ?? 'neutral'}>
      {row.vacancy.closesOn === undefined || row.vacancy.status !== 'published'
        ? t(`recruitment.status.vacancy.${row.vacancy.status}`)
        : t('admin.hiring.board.closes').replace('{date}', row.vacancy.closesOn)}
    </Pill>
  );

const PlacesCell = ({ t, row }: HiringProps & { readonly row: JobRow }): ReactNode =>
  row.requisition === undefined
    ? '—'
    : t('admin.hiring.board.placesOf')
        .replace('{filled}', String(row.requisition.headcountFilled))
        .replace('{requested}', String(row.requisition.headcountRequested));

const ActionCell = ({ t, language, row }: BoardProps & { readonly row: JobRow }): ReactNode =>
  row.requisition === undefined ? null : (
    <a
      href={`/recruitment/requisitions/${row.requisition.requisitionId}?lang=${language}`}
      className="font-semibold text-primary hover:underline"
    >
      {row.vacancy === undefined ? t('admin.hiring.board.advertise') : t('admin.hiring.board.open')}{' '}
      <span aria-hidden="true" className="inline-block rtl:-scale-x-100">
        →
      </span>
    </a>
  );

const openedText = (t: HiringProps['t'], row: JobRow): string =>
  row.vacancy?.openedOn === undefined
    ? ''
    : ` · ${t('admin.hiring.board.opened').replace('{date}', row.vacancy.openedOn)}`;

const JobLine = ({
  t,
  language,
  row,
  units,
}: BoardProps & {
  readonly row: JobRow;
  readonly units: ReadonlyMap<string, string>;
}): ReactNode => (
  <tr>
    <td className="px-4 py-3">
      <span className="flex flex-col">
        <span className="font-semibold">{row.title}</span>
        <span className="text-xs text-muted-foreground">
          <bdi>{row.code}</bdi>
          {openedText(t, row)}
        </span>
      </span>
    </td>
    <td className="px-4 py-3">{units.get(row.requisition?.unitId ?? '') ?? '—'}</td>
    <td className="px-4 py-3 tabular-nums">
      <PlacesCell t={t} row={row} />
    </td>
    <td className="px-4 py-3">
      <PipelineCell t={t} row={row} />
    </td>
    <td className="px-4 py-3 tabular-nums">{row.pipeline?.total ?? 0}</td>
    <td className="px-4 py-3">
      <StatusCell t={t} row={row} />
    </td>
    <td className="px-4 py-3 text-end">
      <ActionCell t={t} language={language} row={row} />
    </td>
  </tr>
);

export const JobsTable = ({
  t,
  language,
  rows,
  units,
}: BoardProps & {
  readonly rows: readonly JobRow[];
  readonly units: ReadonlyMap<string, string>;
}): ReactNode =>
  rows.length === 0 ? (
    <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
      {t('admin.hiring.board.noJobs')}
    </p>
  ) : (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card p-2">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {['job', 'department', 'places', 'pipeline', 'applied', 'status', 'action'].map(
              (key) => (
                <th key={key} className="px-4 py-3 text-start">
                  {key === 'action' ? '' : t(`admin.hiring.board.col.${key}`)}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <JobLine key={row.key} t={t} language={language} row={row} units={units} />
          ))}
        </tbody>
      </table>
    </div>
  );

const nameOf = (
  board: HiringBoard,
  candidateId: string,
  language: Language,
): string | undefined => {
  const name = board.names.get(candidateId);
  return name === undefined ? undefined : textIn(name, language);
};

const Column = ({
  t,
  language,
  column,
  board,
  titles,
}: BoardProps & {
  readonly column: BoardColumn;
  readonly board: HiringBoard;
  readonly titles: ReadonlyMap<string, string>;
}): ReactNode => (
  <section className="flex min-w-[13rem] flex-col gap-2 rounded-2xl border border-border bg-card p-3">
    <h3 className="flex items-center justify-between text-sm font-semibold text-[#4a1222]">
      {t(`admin.hiring.board.column.${column.key}`)}
      <bdi className="tabular-nums">{column.total ?? '—'}</bdi>
    </h3>
    {column.cards.length === 0 ? (
      <p className="text-xs text-muted-foreground">{t('admin.hiring.board.noCards')}</p>
    ) : (
      <ul className="flex flex-col gap-2">
        {column.cards.map((card) => (
          <li key={card.applicationId}>
            <a
              href={`/recruitment/applications/${card.applicationId}?lang=${language}`}
              className="flex flex-col gap-1 rounded-xl border border-border p-2.5 text-sm hover:border-[#b8457a]"
            >
              <PersonName
                name={nameOf(board, card.candidateId, language) ?? card.applicationNumber}
              />
              <span className="text-xs text-muted-foreground">
                {titles.get(card.vacancyId) ?? '—'} · <bdi>{card.appliedOn}</bdi>
              </span>
            </a>
          </li>
        ))}
      </ul>
    )}
    {column.total !== undefined && column.total > column.cards.length ? (
      <p className="text-xs text-muted-foreground">
        {t('admin.hiring.board.more').replace(
          '{count}',
          String(column.total - column.cards.length),
        )}
      </p>
    ) : null}
  </section>
);

/** The pipeline as stages side by side; each person a card that opens their application. */
export const PipelineBoard = ({
  t,
  language,
  board,
  hiring,
}: BoardProps & { readonly board: HiringBoard; readonly hiring: HiringForDisplay }): ReactNode => {
  const titles = new Map(
    (hiring.vacancies?.items ?? []).map((vacancy) => [
      vacancy.vacancyId,
      textIn(vacancy.title, language),
    ]),
  );
  return (
    <div className="grid gap-3 overflow-x-auto md:grid-cols-5">
      {BOARD_COLUMNS.map(({ key }) => {
        const column = board.columns.find((one) => one.key === key);
        return column === undefined ? null : (
          <Column
            key={key}
            t={t}
            language={language}
            column={column}
            board={board}
            titles={titles}
          />
        );
      })}
    </div>
  );
};
