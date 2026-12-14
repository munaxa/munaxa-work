import type { ApplicationView, CandidateView } from '@work/recruitment/contracts';

import { apiRead } from '../shell/api-request';

/**
 * What the redesigned Recruitment page needs beyond the lists (owner, 14 Dec 2026): the
 * applications in each stage of the pipeline, with the server's own count of each stage, and the
 * names of the people on the cards.
 *
 * One read per stage (`status=`), each a page of the newest few with the server's total, so the
 * board never loads a whole pipeline to count it. Names come from one bounded candidates read; a
 * person past it shows their application number instead.
 */

/** The board's columns, in the order a hire happens; each holds one or two pipeline statuses. */
export const BOARD_COLUMNS = [
  { key: 'received', statuses: ['received'] },
  { key: 'screening', statuses: ['screening', 'shortlisted'] },
  { key: 'interview', statuses: ['interviewing', 'evaluated'] },
  { key: 'offered', statuses: ['offered'] },
  { key: 'hired', statuses: ['hired'] },
] as const;

export type ColumnKey = (typeof BOARD_COLUMNS)[number]['key'];

const CARDS = 12;
const NAMES = 100;

interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total: number;
}

export interface BoardColumn {
  readonly key: ColumnKey;
  readonly cards: readonly ApplicationView[];
  /** The server's count of everything in this column; undefined when the read was refused. */
  readonly total: number | undefined;
}

export interface HiringBoard {
  readonly columns: readonly BoardColumn[];
  readonly names: ReadonlyMap<string, CandidateView['displayName']>;
}

const inStatus = (status: string): Promise<Paged<ApplicationView> | undefined> =>
  apiRead<Paged<ApplicationView>>(
    `/recruitment/applications?status=${status}&page=1&size=${String(CARDS)}`,
  );

const columnOf = (
  key: ColumnKey,
  pages: readonly (Paged<ApplicationView> | undefined)[],
): BoardColumn => {
  const refused = pages.some((page) => page === undefined);
  return {
    key,
    cards: pages
      .flatMap((page) => page?.items ?? [])
      .sort((a, b) => b.appliedOn.localeCompare(a.appliedOn))
      .slice(0, CARDS),
    total: refused ? undefined : pages.reduce((sum, page) => sum + (page?.total ?? 0), 0),
  };
};

export const loadBoard = async (): Promise<HiringBoard> => {
  const [columns, candidates] = await Promise.all([
    Promise.all(
      BOARD_COLUMNS.map(async (column) =>
        columnOf(column.key, await Promise.all(column.statuses.map(inStatus))),
      ),
    ),
    apiRead<Paged<CandidateView>>(`/recruitment/candidates?page=1&size=${String(NAMES)}`),
  ]);
  return {
    columns,
    names: new Map(
      (candidates?.items ?? []).map((candidate) => [candidate.candidateId, candidate.displayName]),
    ),
  };
};

/** The server's count of one column, or undefined. */
export const columnTotal = (board: HiringBoard, key: ColumnKey): number | undefined =>
  board.columns.find((column) => column.key === key)?.total;

/** Everyone still moving through (not yet hired), when every stage answered. */
export const inPipeline = (board: HiringBoard): number | undefined => {
  const moving = board.columns.filter((column) => column.key !== 'hired');
  return moving.some((column) => column.total === undefined)
    ? undefined
    : moving.reduce((sum, column) => sum + (column.total ?? 0), 0);
};
