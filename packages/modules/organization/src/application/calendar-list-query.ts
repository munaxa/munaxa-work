import { success, type Query, type QueryHandler } from '@work/kernel';

import type { OrganizationCalendarView } from '../contracts/views.js';
import { OrganizationPermissions } from './organization-permissions.js';
import type { OrganizationDependencies } from './organization-dependencies.js';
import { calendarView } from './organization-views.js';

/**
 * Every organization calendar the tenant has defined, with its working week.
 *
 * The setup screen needs to know whether a working week exists before it offers to define one, and
 * which calendar a public holiday goes on. Without this read the only way to find out was to define
 * a second calendar and be refused for the duplicate code.
 */

export interface ListCalendars extends Query {
  readonly queryName: 'organization.list-calendars';
}

export const listCalendarsHandler = (
  dependencies: OrganizationDependencies,
): QueryHandler<ListCalendars, readonly OrganizationCalendarView[]> => ({
  queryName: 'organization.list-calendars',
  permission: OrganizationPermissions.calendarRead,

  handle: async () =>
    dependencies.unitOfWork.execute(async (transaction) =>
      success(
        [...(await dependencies.stores.calendars.list(transaction))]
          .sort((left, right) => left.code.localeCompare(right.code))
          .map(calendarView),
      ),
    ),
});
