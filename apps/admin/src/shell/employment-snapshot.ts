import type { EmploymentView } from '@work/employment/contracts';

/**
 * What `GET /employments/{id}` answers: the employment as it stood on a date, wrapped with its
 * timelines (`asOf`, `assignments`, `reportingLine`, `contract`).
 *
 * Every screen that names a person from an employment wants only `employment`. Reading the body
 * as a bare `EmploymentView` (as several screens did) finds no `employmentId`, no number and no
 * name, so the screen shows identifiers and "not resolved" and its forms post to
 * `/employments//…`. Reading it through here keeps one place that knows the shape.
 */
export interface EmploymentSnapshotBody {
  readonly employment?: EmploymentView;
}

export const employmentOf = (
  body: EmploymentSnapshotBody | undefined,
): EmploymentView | undefined => body?.employment;
