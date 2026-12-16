import type { ReactNode } from 'react';
import type { OnboardingView, TaskView } from '@work/onboarding/contracts';

import { InlineAction } from '../shell/form-kit';
import { PersonName } from '../shell/job-name';
import { Pill, type PillTone } from '../shell/page-tabs';
import { StatBoard } from '../shell/stat-board';

import type { OnboardingForDisplay } from './api';
import type { Language } from './locale';
import { advanceOnboarding } from './onboarding-actions';
import type { Translate } from './sections';

/**
 * Onboarding, redesigned (owner, 14 Dec 2026, mockup approved): one big card for the tasks past
 * their date, white cards for the rest, and the joiners as one table with their checklist, first
 * day, late tasks and the button that moves them on.
 *
 * Every number is counted from what the page already read; nothing here makes a read of its own.
 */

interface BoardProps {
  readonly t: Translate;
  readonly language: Language;
}

export type OnboardingTab = 'joiners' | 'waiting' | 'overdue' | 'checklists';

const at = (language: Language, view: OnboardingTab): string =>
  `/onboarding?view=${view}&lang=${language}`;

/** Joiners still being onboarded: neither finished nor cancelled. */
export const activeJoiners = (onboarding: OnboardingForDisplay): readonly OnboardingView[] =>
  onboarding.onboardings.filter((each) => each.state !== 'completed' && each.state !== 'cancelled');

export const OnboardingFigures = ({
  t,
  language,
  onboarding,
}: BoardProps & { readonly onboarding: OnboardingForDisplay }): ReactNode => {
  const known = (value: number): number | undefined => (onboarding.unavailable ? undefined : value);
  return (
    <StatBoard
      lead={{
        key: 'overdue',
        label: t('admin.onboarding.board.overdue'),
        value: known(onboarding.overdue.length),
        action: { label: t('admin.onboarding.board.seeOverdue'), href: at(language, 'overdue') },
      }}
      figures={[
        {
          key: 'joiners',
          label: t('admin.onboarding.board.joiners'),
          value: known(activeJoiners(onboarding).length),
          hint: t('admin.onboarding.board.joinersHint'),
          href: at(language, 'joiners'),
        },
        {
          key: 'waiting',
          label: t('admin.onboarding.board.waiting'),
          value: known(onboarding.awaiting.length),
          hint: t('admin.onboarding.board.waitingHint'),
          href: at(language, 'waiting'),
        },
        {
          key: 'finished',
          label: t('admin.onboarding.board.finished'),
          value: known(onboarding.onboardings.filter((each) => each.state === 'completed').length),
          hint: t('admin.onboarding.board.finishedHint'),
          href: at(language, 'joiners'),
        },
        {
          key: 'checklists',
          label: t('admin.onboarding.board.checklists'),
          value: known(onboarding.plans.length),
          hint: t('admin.onboarding.board.checklistsHint'),
          href: at(language, 'checklists'),
        },
      ]}
    />
  );
};

const NEXT: Readonly<Record<string, string>> = {
  draft: 'admin.onboarding.toPreboarding',
  preboarding: 'admin.onboarding.toStarted',
  in_progress: 'admin.onboarding.toCompleted',
};

const TONE: Readonly<Record<string, PillTone>> = {
  draft: 'neutral',
  preboarding: 'approved',
  in_progress: 'waiting',
  completed: 'done',
  cancelled: 'neutral',
};

/** A joiner's name and employee number, as the jobs list gave them. */
export interface JoinerName {
  readonly name?: string;
  readonly number: string;
  readonly personId?: string;
  readonly photo?: string;
}

const lateOf = (overdue: readonly TaskView[]): ReadonlyMap<string, number> => {
  const counts = new Map<string, number>();
  for (const task of overdue) {
    counts.set(task.onboardingId, (counts.get(task.onboardingId) ?? 0) + 1);
  }
  return counts;
};

const StatusCell = ({
  t,
  state,
  late,
}: {
  readonly t: Translate;
  readonly state: string;
  readonly late: number;
}): ReactNode =>
  late > 0 ? (
    <Pill tone="refused">
      {t('admin.onboarding.board.lateTasks').replace('{count}', String(late))}
    </Pill>
  ) : (
    <Pill tone={TONE[state] ?? 'neutral'}>{t(`onboarding.state.${state}`)}</Pill>
  );

const JoinerLine = ({
  t,
  language,
  joiner,
  person,
  checklist,
  late,
  back,
}: BoardProps & {
  readonly joiner: OnboardingView;
  readonly person: JoinerName | undefined;
  readonly checklist: string | undefined;
  readonly late: number;
  readonly back: string;
}): ReactNode => {
  const next = NEXT[joiner.state];
  return (
    <tr className="border-t border-border">
      <td className="px-4 py-3">
        <PersonName
          name={
            person?.name ?? (person === undefined ? t('admin.onboarding.unknownJoiner') : undefined)
          }
          number={person?.number ?? ''}
          personId={person?.personId}
          photo={person?.photo}
        />
      </td>
      <td className="px-4 py-3">{checklist ?? t('admin.onboarding.noChecklist')}</td>
      <td className="px-4 py-3">
        <bdi>{joiner.plannedStartOn}</bdi>
      </td>
      <td className="px-4 py-3">
        <StatusCell t={t} state={joiner.state} late={late} />
      </td>
      <td className="px-4 py-3">
        {next === undefined ? null : (
          <InlineAction
            action={advanceOnboarding}
            back={back}
            fields={{
              onboardingId: joiner.onboardingId,
              state: joiner.state,
              expectedVersion: String(joiner.version),
            }}
            label={t(next)}
          />
        )}
      </td>
      <td className="px-4 py-3 text-end">
        <a
          className="font-medium text-[#5b1a2b] underline-offset-4 hover:underline"
          href={`/onboarding/${joiner.onboardingId}?lang=${language}`}
        >
          {t('admin.onboarding.board.open')}
        </a>
      </td>
    </tr>
  );
};

const COLUMNS = ['joiner', 'checklist', 'firstDay', 'status', 'next', 'open'] as const;

export const JoinersTable = ({
  t,
  language,
  onboarding,
  people,
  planNames,
  back,
}: BoardProps & {
  readonly onboarding: OnboardingForDisplay;
  readonly people: ReadonlyMap<string, JoinerName>;
  readonly planNames: ReadonlyMap<string, string>;
  readonly back: string;
}): ReactNode => {
  if (onboarding.unavailable || onboarding.onboardings.length === 0) {
    return (
      <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
        {t(onboarding.unavailable ? 'onboarding.label.unavailable' : 'admin.onboarding.board.none')}
      </p>
    );
  }
  const late = lateOf(onboarding.overdue);
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card p-2">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {COLUMNS.map((key) => (
              <th key={key} className="px-4 py-3 text-start">
                {key === 'open' ? '' : t(`admin.onboarding.board.col.${key}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {onboarding.onboardings.map((joiner) => (
            <JoinerLine
              key={joiner.onboardingId}
              t={t}
              language={language}
              joiner={joiner}
              person={people.get(joiner.employmentId)}
              checklist={joiner.planId === undefined ? undefined : planNames.get(joiner.planId)}
              late={late.get(joiner.onboardingId) ?? 0}
              back={back}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};
