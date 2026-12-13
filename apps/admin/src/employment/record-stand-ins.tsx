import type { ReactNode } from 'react';
import type { EmploymentView } from '@work/employment/contracts';

import type { StandInView } from '../leave/stand-ins';
import { apiRead } from '../shell/api-request';
import type { Language, Translate } from '../shell/locale';

/**
 * Stand-ins on a person's page (owner, 13 Dec 2026): when this person is away and someone approves
 * for them, and when this person stands in for someone else, each with the last day. Read from the
 * stand-ins list, which only a person who may arrange stand-ins can read; anybody else sees nothing.
 */

export interface StandInNote {
  readonly kind: 'away' | 'standingIn';
  readonly name: string;
  readonly until: string;
}

const pick = (job: EmploymentView | undefined, language: Language): string => {
  const name = job?.personName;
  return name?.[language] ?? name?.['en'] ?? job?.employmentNumber ?? '—';
};

const nameOf = async (employmentId: string | undefined, language: Language): Promise<string> =>
  employmentId === undefined
    ? '—'
    : pick(
        await apiRead<EmploymentView>(`/employments/${encodeURIComponent(employmentId)}`),
        language,
      );

const live = (cover: StandInView, today: string): boolean =>
  cover.status === 'active' && cover.toDate >= today;

export const loadStandInNotes = async (
  employmentId: string,
  language: Language,
  today: string,
): Promise<readonly StandInNote[]> => {
  const covers = await apiRead<{ readonly items: readonly StandInView[] }>(
    '/identity/approval-covers',
  );
  const mine = (covers?.items ?? []).filter(
    (cover) =>
      live(cover, today) &&
      (cover.approverEmploymentId === employmentId || cover.standInEmploymentId === employmentId),
  );
  return Promise.all(
    mine.map(async (cover) =>
      cover.approverEmploymentId === employmentId
        ? {
            kind: 'away' as const,
            name: await nameOf(cover.standInEmploymentId, language),
            until: cover.toDate,
          }
        : {
            kind: 'standingIn' as const,
            name: await nameOf(cover.approverEmploymentId, language),
            until: cover.toDate,
          },
    ),
  );
};

export const StandInNotes = ({
  t,
  notes,
}: {
  readonly t: Translate;
  readonly notes: readonly StandInNote[];
}): ReactNode =>
  notes.length === 0 ? null : (
    <ul className="flex flex-col gap-2">
      {notes.map((note) => (
        <li
          key={`${note.kind}-${note.name}-${note.until}`}
          className="rounded-xl border border-[#e7c98a] bg-[#fdf6e7] px-4 py-2 text-sm font-medium text-[#5a3b00]"
        >
          {t(`admin.standIns.profile.${note.kind}`)
            .replace('{name}', note.name)
            .replace('{date}', note.until)}
        </li>
      ))}
    </ul>
  );
