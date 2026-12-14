import type { ReactNode } from 'react';

import type { JobPerson } from './choices';

/**
 * A job named for a person to read (owner ask 6 Dec 2026): the employee's name with their employee
 * number beneath, the number alone when the reader may not read the person, and the identifier
 * only when the job is not one the reader can see at all.
 *
 * Content only, so each screen keeps its own table cell around it.
 */
export const JobName = ({
  job,
  employmentId,
}: {
  readonly job: JobPerson | undefined;
  readonly employmentId: string;
}): ReactNode => {
  if (job === undefined) {
    return (
      <span className="font-mono text-xs text-muted-foreground">
        <bdi>{employmentId}</bdi>
      </span>
    );
  }
  return <PersonName name={job.name} number={job.number} />;
};

/** The first letters of a name's first two words, for the circle before it. */
const initialsOf = (name: string | undefined): string =>
  (name ?? '')
    .split(/\s+/u)
    .filter((word) => word !== '')
    .slice(0, 2)
    // "Al-" (ال) is an article, not a name: "يزن القضاة" gives ي and ق.
    .map((word) => word.replace(/^ال(?=\p{L}{2})/u, '').slice(0, 1))
    // Kept apart so two Arabic letters do not join into one shape.
    .join('\u200c');

/**
 * A person in a table: initials in a soft circle, the name, and the employee number beneath when
 * there is one, as in the Overview's "Fix these" table (owner test, 14 Dec 2026: every table like
 * that one). For a screen that has the name already and no job to look up.
 */
export const PersonName = ({
  name,
  number = '',
}: {
  readonly name: string | undefined;
  readonly number?: string;
}): ReactNode => {
  const initials = initialsOf(name);
  return (
    <span className="flex items-center gap-3">
      {initials === '' ? null : (
        <span
          aria-hidden="true"
          className="work-tone-rose grid size-9 shrink-0 place-items-center rounded-full font-display text-xs font-semibold text-[var(--work-ink)]"
        >
          {initials}
        </span>
      )}
      <span className="flex min-w-0 flex-col">
        <span className="text-sm font-semibold text-foreground">{name ?? <bdi>{number}</bdi>}</span>
        {name === undefined || number === '' ? null : (
          <span className="text-xs text-muted-foreground">
            <bdi>{number}</bdi>
          </span>
        )}
      </span>
    </span>
  );
};
