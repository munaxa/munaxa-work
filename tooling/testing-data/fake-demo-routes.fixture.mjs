/**
 * The routes only the demo dataset uses, added to the in-memory fake (fake-work-api.fixture.mjs):
 * the working week and holidays, contracts, activation, reporting lines, Jordan payroll profiles
 * and leave requests, each answering as the real API did on 30 Nov 2026.
 */

import { randomUUID } from 'node:crypto';

export const addDemoRoutes = ({ route, table, add, one, ok, conflict, byQuery, V }) => {
  // Demo dataset only: the working week and holidays, contracts and activation.
  route('GET', `${V}/organization/calendars`, () => ok(table('calendars')));
  route('POST', `${V}/organization/calendars`, (_, body) =>
    ok({ calendarId: add('calendars', { calendarId: randomUUID(), ...body }).calendarId }),
  );
  route('POST', `${V}/organization/calendars/([^/]+)/days`, (match, body) =>
    table('calendarDays').some((d) => d.calendarId === match[1] && d.onDate === body.onDate)
      ? conflict('calendar_day_exists')
      : ok(add('calendarDays', { calendarId: match[1], ...body })),
  );
  route('GET', `${V}/organization/working-calendar`, (_, __, query) =>
    ok({
      days: table('calendarDays').filter(
        (d) => d.onDate >= query.get('from') && d.onDate <= query.get('to'),
      ),
    }),
  );
  route('GET', `${V}/employments/([^/]+)/contracts`, (match) =>
    ok(table('contracts').filter((c) => c.employmentId === match[1])),
  );
  route('POST', `${V}/employments/([^/]+)/contracts`, (match, body) =>
    ok(add('contracts', { contractId: randomUUID(), employmentId: match[1], ...body })),
  );
  route('POST', `${V}/employments/([^/]+)/status`, (match, body) => {
    const employment = one('employments', 'employmentId', match[1]);
    if (employment.version !== body.expectedVersion) return conflict('concurrent_modification');
    if (employment.status !== 'draft') return conflict('transition_not_permitted');
    Object.assign(employment, { status: body.status, version: employment.version + 1 });
    add('statusChanges', { employmentId: match[1], ...body });
    return ok({ status: body.status });
  });

  // Demo dataset only: reporting lines, Jordan payroll profiles and leave requests.
  route('GET', `${V}/employments/([^/]+)/reporting-lines`, (match) =>
    ok(table('reportingLines').filter((line) => line.employmentId === match[1])),
  );
  route('POST', `${V}/employments/([^/]+)/manager`, (match, body) =>
    ok(add('reportingLines', { reportingLineId: randomUUID(), employmentId: match[1], ...body })),
  );
  route('GET', `${V}/payroll/employments/([^/]+)/statutory-profiles/([A-Z]{2})`, (match) => {
    const profile = table('statutoryProfiles').find(
      (one) => one.employmentId === match[1] && one.countryCode === match[2],
    );
    return profile === undefined ? { status: 404, body: { status: 404 } } : ok(profile);
  });
  route('PUT', `${V}/payroll/employments/([^/]+)/statutory-profiles/([A-Z]{2})`, (match, body) =>
    ok(
      add('statutoryProfiles', {
        employmentId: match[1],
        countryCode: match[2],
        version: 1,
        ...body,
      }),
    ),
  );
  route('GET', `${V}/leave/requests`, (_, __, query) =>
    ok({ items: byQuery(table('leaveRequests'), query, ['employmentId', 'leaveTypeId']) }),
  );
  route('POST', `${V}/leave/requests`, (_, body) =>
    ok(add('leaveRequests', { leaveRequestId: randomUUID(), state: 'draft', version: 1, ...body })),
  );
  route('POST', `${V}/leave/requests/([^/]+)/submission`, (match, body) => {
    const request = one('leaveRequests', 'leaveRequestId', match[1]);
    if (request.version !== body.expectedVersion) return conflict('concurrent_modification');
    if (request.state !== 'draft') return conflict('leave_request_not_draft');
    const policy = table('leavePolicies').find((p) => p.leaveTypeId === request.leaveTypeId);
    const state = policy?.approvalsRequired === 0 ? 'approved' : 'submitted';
    Object.assign(request, { state, version: request.version + 1 });
    return ok({ state });
  });
};
