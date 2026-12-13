import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { PendingApprovalView } from '@work/workflow/contracts';

import {
  pastTimeLimit,
  type StepLimits,
  type WaitingItem,
  type WaitingKind,
} from '../home/waiting';
import type { Translate } from '../shell/locale';
import { Pill, type PillTone } from '../shell/page-tabs';
import { StatBoard } from '../shell/stat-board';

/**
 * Approvals (redesigned, owner 13 Dec 2026): one big card for what waits on the reader, four plain
 * figures (leave, expense claims, pay and other, past time limit), filter chips, and ONE list of
 * everything waiting wherever it waits: leave and claims on their own steps, and the approval
 * processes in Workflow. Each row opens where it is decided.
 */

export const KINDS = ['all', 'leave', 'claims', 'other'] as const;
export type KindFilter = (typeof KINDS)[number];

export const GROUP: Readonly<Record<WaitingKind, Exclude<KindFilter, 'all'>>> = {
  doctor: 'leave',
  hrLeave: 'leave',
  teamLeave: 'leave',
  hrClaim: 'claims',
  teamClaim: 'claims',
  approval: 'other',
};

const STEP: Record<WaitingKind, string> = {
  doctor: 'doctor',
  hrLeave: 'hr',
  hrClaim: 'hr',
  teamLeave: 'manager',
  teamClaim: 'manager',
  approval: 'approver',
};

const TONE: Record<Exclude<KindFilter, 'all'>, PillTone> = {
  leave: 'approved',
  claims: 'waiting',
  other: 'neutral',
};

export interface BoardProps {
  readonly t: Translate;
  readonly language: string;
  readonly items: readonly WaitingItem[];
  readonly pending:
    { readonly items: readonly PendingApprovalView[]; readonly total: number } | undefined;
  readonly today: string;
  /** Each leave and claim flow's step time limit, when the reader may read them. */
  readonly limits?: StepLimits | undefined;
  readonly now?: Date;
}

/** Workflow's overdue steps plus leave and claims past their flow's time limit. */
export const lateCount = (
  items: readonly WaitingItem[],
  pending: BoardProps['pending'],
  limits: StepLimits | undefined,
  now: Date,
): number | undefined => {
  if (pending === undefined && limits === undefined) return undefined;
  const flows = pending?.items.filter((step) => step.serviceLevel?.state === 'overdue').length ?? 0;
  const own =
    limits === undefined ? 0 : items.filter((item) => pastTimeLimit(item, limits, now)).length;
  return flows + own;
};

const shortDate = (value: string): string => {
  const [year, month, day] = value.slice(0, 10).split('-');
  return `${day ?? ''}/${month ?? ''}/${year ?? ''}`;
};

/** Leave and claims from their own steps, plus Workflow's own total (more than its page). */
export const waitingTotal = (
  items: readonly WaitingItem[],
  pending: BoardProps['pending'],
): number | undefined => {
  const own = items.filter((item) => item.kind !== 'approval').length;
  return pending === undefined && items.length === 0 ? undefined : own + (pending?.total ?? 0);
};

export const ApprovalFigures = ({
  t,
  language,
  items,
  pending,
  limits,
  now,
}: BoardProps): ReactNode => {
  const count = (group: Exclude<KindFilter, 'all'>): number =>
    items.filter((item) => GROUP[item.kind] === group).length;
  const oldest = [...items].sort((a, b) => a.date.localeCompare(b.date))[0];
  return (
    <StatBoard
      lead={{
        key: 'waiting',
        label: t('admin.queue.board.waiting'),
        value: waitingTotal(items, pending),
        ...(oldest === undefined
          ? {}
          : { hint: t('admin.queue.board.oldest').replace('{date}', shortDate(oldest.date)) }),
        ...(oldest === undefined
          ? {}
          : { action: { label: t('admin.queue.board.review'), href: oldest.href } }),
      }}
      figures={[
        {
          key: 'leave',
          label: t('admin.queue.kind.leave'),
          value: count('leave'),
          href: `/approvals?kind=leave&lang=${language}`,
        },
        {
          key: 'claims',
          label: t('admin.queue.kind.claims'),
          value: count('claims'),
          href: `/approvals?kind=claims&lang=${language}`,
        },
        {
          key: 'other',
          label: t('admin.queue.kind.other'),
          value: pending?.total ?? count('other'),
          href: `/approvals?kind=other&lang=${language}`,
        },
        {
          key: 'late',
          label: t('admin.queue.board.late'),
          value: lateCount(items, pending, limits, now ?? new Date()),
        },
      ]}
    />
  );
};

export const KindChips = ({
  t,
  language,
  kind,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly kind: KindFilter;
}): ReactNode => (
  <nav aria-label={t('admin.queue.filter')} className="flex flex-wrap gap-2">
    {KINDS.map((one) => (
      <a
        key={one}
        href={`/approvals?kind=${one}&lang=${language}`}
        aria-current={one === kind ? 'true' : undefined}
        className={`rounded-full border px-3 py-1 text-sm ${one === kind ? 'border-[#5b1a2b] bg-[#5b1a2b] text-white' : 'border-border bg-card'}`}
      >
        {t(`admin.queue.kind.${one}`)}
      </a>
    ))}
  </nav>
);

const Th = ({ children }: { readonly children?: ReactNode }): ReactNode => (
  <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">{children}</th>
);

export const WaitingList = ({
  t,
  items,
  kind,
}: BoardProps & { readonly kind: KindFilter }): ReactNode => {
  const rows = items.filter((item) => kind === 'all' || GROUP[item.kind] === kind);
  if (rows.length === 0)
    return <p className="text-sm text-muted-foreground">{t('admin.queue.none')}</p>;
  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full text-sm">
        <thead className="border-b border-border">
          <tr>
            <Th>{t('admin.queue.column.kind')}</Th>
            <Th>{t('admin.queue.column.who')}</Th>
            <Th>{t('admin.queue.column.what')}</Th>
            <Th>{t('admin.queue.column.step')}</Th>
            <Th>{t('admin.queue.column.since')}</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => (
            <tr key={item.id} className="border-t border-border">
              <td className="px-4 py-3">
                <Pill tone={TONE[GROUP[item.kind]]}>
                  {t(`admin.queue.kind.${GROUP[item.kind]}`)}
                </Pill>
              </td>
              <td className="px-4 py-3 font-semibold">{item.who ?? '—'}</td>
              <td className="px-4 py-3">
                <bdi>{item.title ?? '—'}</bdi>
              </td>
              <td className="px-4 py-3">{t(`admin.queue.step.${STEP[item.kind]}`)}</td>
              <td className="px-4 py-3 tabular-nums">{shortDate(item.date)}</td>
              <td className="px-4 py-3 text-end">
                <a
                  href={item.href}
                  className="text-sm font-semibold text-[#5b1a2b] hover:underline"
                >
                  {t('admin.queue.open')} →
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
};

/** Workflow's own waiting steps as list rows (its process code is what Workflow stores). */
export const flowItems = (
  pending: BoardProps['pending'],
  language: string,
): readonly WaitingItem[] =>
  (pending?.items ?? []).map((step) => ({
    id: `approval:${step.stepId}`,
    kind: 'approval',
    title: step.definitionCode,
    who: undefined,
    date: String(step.startedOn).slice(0, 10),
    href: `/approvals/${encodeURIComponent(step.instanceId)}?lang=${language}`,
  }));
