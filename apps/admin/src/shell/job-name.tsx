import type { ReactNode } from 'react';

import type { JobPerson } from './choices';
import { initialsOf, PersonAvatar, photoAddress } from './person-avatar';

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
  return (
    <PersonName name={job.name} number={job.number} personId={job.personId} photo={job.photo} />
  );
};

/**
 * A person in a table: initials in a soft circle, the name, and the employee number beneath when
 * there is one, as in the Overview's "Fix these" table (owner test, 14 Dec 2026: every table like
 * that one). For a screen that has the name already and no job to look up.
 */
export const PersonName = ({
  name,
  number = '',
  personId,
  photo,
}: {
  readonly name: string | undefined;
  readonly number?: string;
  /** With `photo`, their picture in the circle instead of initials (owner test 16 Dec 2026). */
  readonly personId?: string | undefined;
  readonly photo?: string | undefined;
}): ReactNode => {
  const hasPicture = photoAddress(personId, photo) !== undefined;
  return (
    <span className="flex items-center gap-3">
      {!hasPicture && initialsOf(name) === '' ? null : (
        <PersonAvatar personId={personId} photoReference={photo} name={name} tone="rose" />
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
