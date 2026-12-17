/**
 * One change to a pay item or pay plan definition (review L-1, 17 Dec 2026): only the fields that
 * changed, before and after, who and when. No salaries.
 */
export interface CompensationSetupChangeView {
  readonly subjectKind: 'component' | 'plan';
  readonly subjectId: string;
  readonly previous: Readonly<Record<string, unknown>>;
  readonly next: Readonly<Record<string, unknown>>;
  readonly changedBy: string;
  readonly changedAt: string;
}
