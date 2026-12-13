import type { OrganizationCalendarView } from '@work/organization/contracts';

import { apiRead } from '../shell/api-request';
import { companyCalendar, type Holiday } from './week-forms';

/** Leave's working-calendar read is bounded at about a year; this asks for the next 400 days. */
const HORIZON_DAYS = 399;
const MILLISECONDS_PER_DAY = 86_400_000;

/** The company's working week and its public holidays ahead, for Work week and Public holidays. */
export const loadCompanyTime = async (): Promise<{
  readonly calendar: OrganizationCalendarView | undefined;
  readonly holidays: readonly Holiday[];
}> => {
  const from = new Date().toISOString().slice(0, 10);
  const to = new Date(Date.now() + HORIZON_DAYS * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
  const [calendars, view] = await Promise.all([
    apiRead<readonly OrganizationCalendarView[]>('/organization/calendars'),
    apiRead<{ readonly days?: readonly (Holiday & { readonly kind: string })[] }>(
      `/organization/working-calendar?from=${from}&to=${to}`,
    ),
  ]);
  return {
    calendar: companyCalendar(calendars),
    holidays: (view?.days ?? []).filter((day) => day.kind === 'holiday'),
  };
};
