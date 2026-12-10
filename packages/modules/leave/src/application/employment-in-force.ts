import type { EmploymentForLeave } from './leave-ports.js';

/** The statuses in which an employment is in force: employed, even if stood down. */
const IN_FORCE: ReadonlySet<string> = new Set(['active', 'suspended']);

/** Whether the employment is in force and covers every date of the request. */
export const inForce = (
  employment: EmploymentForLeave,
  fromDate: string,
  toDate: string,
): boolean =>
  IN_FORCE.has(employment.status) &&
  employment.startDate <= fromDate &&
  (employment.endDate === undefined || toDate <= employment.endDate);
