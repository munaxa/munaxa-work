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
  return (
    <span className="flex flex-col">
      <span className="text-sm text-foreground">{job.name ?? <bdi>{job.number}</bdi>}</span>
      {job.name === undefined || job.number === '' ? null : (
        <span className="text-xs text-muted-foreground">
          <bdi>{job.number}</bdi>
        </span>
      )}
    </span>
  );
};
