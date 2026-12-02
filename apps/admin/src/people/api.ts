import type { DuplicateCandidateView, PersonView } from '@work/people/contracts';
import { apiOutcome, apiRead, type ApiState } from '../shell/api-request';

/**
 * Reading the register from the API.
 *
 * The types come from the module's published *contracts*, never from its internals — which is what
 * the lint layer enforces, and what keeps this screen from breaking on a refactor it has no
 * business knowing about. In this module it matters twice over: the contracts are also where the
 * redaction is expressed, so a screen written against them cannot accidentally render a field the
 * API withheld.
 *
 * **Every call fails closed.** An unreachable API or a refusal renders an explanation rather than
 * an error page, and the register read's own answer is kept so the page can say which it was:
 * signed out, not a member, not permitted, or unavailable (H-3).
 */

export interface RegisterForDisplay {
  readonly people: readonly PersonView[];
  readonly duplicates: readonly DuplicateCandidateView[];
  /** True when the API could not be reached or refused the caller. */
  readonly unavailable: boolean;
  /** What the register read answered, so the page can say *why* it is empty (H-3). */
  readonly state: ApiState;
}

/**
 * One fetch, failing closed.
 *
 * `cache: 'no-store'` because a register shown as at a date must not be a cached answer for a
 * different date — and because the whole point of the `asOf` parameter is that the answer changes
 * with it. It matters more here than for an org chart: a cached page of personal data is a page of
 * personal data sitting somewhere nobody chose.
 */
const read = async <TValue>(path: string): Promise<TValue | undefined> =>
  apiRead<TValue>(`/people${path}`);

interface Page<TItem> {
  readonly items: readonly TItem[];
}

export const loadRegister = async (asOf?: string): Promise<RegisterForDisplay> => {
  // The register lists up to 100 people (People's largest page); the default of 25 hid everyone
  // added after the 25th (walkthrough 2 Dec).
  const query = asOf === undefined ? '?size=100' : `?size=100&asOf=${encodeURIComponent(asOf)}`;
  // Issued together rather than in sequence: two round trips one after another is twice the
  // latency for a page that needs both before it renders anything.
  const [people, duplicates] = await Promise.all([
    apiOutcome<Page<PersonView>>(`/people${query}`),
    read<Page<DuplicateCandidateView>>('/duplicates?status=pending'),
  ]);

  return {
    people: people.kind === 'ok' ? people.value.items : [],
    duplicates: duplicates?.items ?? [],
    unavailable: people.kind !== 'ok',
    state: people.kind,
  };
};
