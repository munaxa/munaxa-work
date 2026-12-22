/**
 * Every person, employment and per-employment record, after the shared configuration
 * (load-steps.mjs). Check-before-create like the rest of the loader: each record is found by a
 * deterministic key first, so a second run writes nothing.
 *
 * The demo dataset adds three things the synthetic one leaves out: reporting lines (who manages
 * whom), a Jordan payroll profile for each job, and a few leave requests.
 */

import { isDraft, money, V1, versionOf } from './load-steps.mjs';

/** One person, their work e-mail, employment, assignment, balances, schedule and pay. */
const employeeSteps = async (context, shared, employee) => {
  const { api, ensure, isPlanned, dataset } = context;
  const tag = employee.personNumber;
  const several = (list) => list.length > 1;
  const person = await ensure(`person ${tag}`, {
    find: async () =>
      (await api.list(`${V1}/people`, { term: employee.personNumber })).find(
        (one) => one.personNumber === employee.personNumber,
      ),
    create: () =>
      api.post(`${V1}/people`, {
        personNumber: employee.personNumber,
        legalName: employee.legalName,
        dateOfBirth: employee.dateOfBirth,
        effectiveFrom: dataset.effectiveFrom,
      }),
  });
  const personId = person.record.personId;
  await ensure(`work e-mail of ${tag}`, {
    find: async () =>
      isPlanned(person)
        ? undefined
        : ((await api.get(`${V1}/people/${personId}/profile`))?.contacts ?? []).find(
            (contact) => contact.value === employee.email,
          ),
    create: () =>
      api.post(`${V1}/people/${personId}/contacts`, {
        channel: 'email',
        purpose: 'work',
        value: employee.email,
        isPrimary: true,
        effectiveFrom: dataset.effectiveFrom,
      }),
  });
  const employment = await ensure(`employment ${employee.externalEmployeeNumber}`, {
    find: async () =>
      isPlanned(person) ? undefined : (await api.list(`${V1}/employments`, { personId }))[0],
    create: () =>
      api.post(`${V1}/employments`, {
        personId,
        externalEmployeeNumber: employee.externalEmployeeNumber,
        // The company's own employee number (AMCO100), when the roster gives one; else generated.
        ...(employee.employmentNumber === undefined
          ? {}
          : { employmentNumber: employee.employmentNumber }),
        employmentTypeCode: employee.employmentTypeCode,
        startDate: employee.startDate,
      }),
  });
  const employmentId = employment.record.employmentId;
  await ensure(`assignment of ${employee.externalEmployeeNumber}`, {
    find: async () =>
      isPlanned(employment)
        ? undefined
        : (await api.list(`${V1}/employments/${employmentId}/assignments`))[0],
    create: () =>
      api.post(`${V1}/employments/${employmentId}/assignments`, {
        unitId: shared.departments[employee.departmentCode].record.id,
        positionId: shared.positions[employee.positionCode].record.id,
        assignmentType: 'primary',
        fte: 1,
        effectiveFrom: employee.startDate,
      }),
  });
  if (dataset.activateEmployments) {
    // A new employment is a draft; the demo's people are working.
    await ensure(`activation of ${employee.externalEmployeeNumber}`, {
      find: async () =>
        !isPlanned(employment) && employment.record.status !== 'draft'
          ? employment.record
          : undefined,
      create: () =>
        // Effective now, not back-dated to the start date: Employment records the draft at the
        // moment the employment is created, and reads a status as the latest record effective on
        // a date, so an activation dated before that draft would lose to it on every later date
        // and payroll would leave everyone out (finding F-3 in the report).
        api.post(`${V1}/employments/${employmentId}/status`, {
          status: 'active',
          expectedVersion: versionOf(employment.record),
        }),
    });
  }
  if (dataset.activateEmployments) {
    // The person too, as the website's New employee screen does once the job starts (admin
    // job-writes.ts activateDraftPerson): otherwise the profile reads "New, not yet active".
    await ensure(`activation of ${tag}`, {
      find: async () => {
        if (isPlanned(person)) return undefined;
        const current = await api.get(`${V1}/people/${personId}`);
        return current?.status !== undefined && current.status !== 'draft' ? current : undefined;
      },
      create: async () => {
        const current = await api.get(`${V1}/people/${personId}`);
        return api.patch(`${V1}/people/${personId}/status`, {
          status: 'active',
          expectedVersion: versionOf(current),
        });
      },
    });
  }
  if (dataset.contract !== undefined) {
    // Leave spreads the contracted weekly hours over the working week to size a day.
    await ensure(`contract of ${employee.externalEmployeeNumber}`, {
      find: async () =>
        isPlanned(employment)
          ? undefined
          : (await api.list(`${V1}/employments/${employmentId}/contracts`))[0],
      create: () =>
        api.post(`${V1}/employments/${employmentId}/contracts`, {
          ...dataset.contract,
          startDate: employee.startDate,
          // In force from the start, so leave on any earlier date finds the weekly hours.
          effectiveFrom: employee.startDate,
        }),
    });
  }
  for (const leave of dataset.leave) {
    const leaveType = shared.leaveTypes[leave.type.code];
    const label = several(dataset.leave) ? `${leave.type.code} entitlement` : 'leave entitlement';
    await ensure(`${label} of ${employee.externalEmployeeNumber}`, {
      find: async () =>
        isPlanned(employment) || isPlanned(leaveType)
          ? undefined
          : (
              await api.list(`${V1}/leave/entitlements`, {
                employmentId,
                leaveTypeId: leaveType.record.leaveTypeId,
              })
            )[0],
      create: () =>
        api.post(`${V1}/leave/entitlements`, {
          employmentId,
          leaveTypeId: leaveType.record.leaveTypeId,
          onDate: dataset.entitlementDate(employee),
          grantedMinutes: leave.minutesFor(employee),
          source: 'opening',
        }),
    });
  }
  // Attendance lists no assignments; an existing one is refused as an overlap (409).
  await ensure(`schedule assignment of ${employee.externalEmployeeNumber}`, {
    find: async () => undefined,
    create: () =>
      api.post(`${V1}/attendance/schedules/${shared.schedule.record.scheduleId}/assignments`, {
        employmentId,
        effectiveFrom: employee.startDate,
      }),
    conflictMeansExists: true,
  });
  for (const { definition, amountFor } of dataset.components) {
    const component = shared.components[definition.code];
    const label = several(dataset.components) ? definition.code : 'base salary';
    await ensure(`${label} of ${employee.externalEmployeeNumber}`, {
      find: async () =>
        isPlanned(employment) || isPlanned(component)
          ? undefined
          : (
              await api.list(`${V1}/compensation/recurring`, {
                employmentId,
                componentId: component.record.componentId,
              })
            )[0],
      create: () =>
        api.post(`${V1}/compensation/recurring`, {
          employmentId,
          componentId: component.record.componentId,
          amount: money(dataset.currency, amountFor(employee)),
          effectiveFrom: employee.startDate,
        }),
    });
  }
  if (employee.statutoryProfile !== undefined) {
    const country = dataset.legalEntity.countryCode;
    const path = `${V1}/payroll/employments/${employmentId}/statutory-profiles/${country}`;
    await ensure(`payroll profile ${country} of ${employee.externalEmployeeNumber}`, {
      find: () => (isPlanned(employment) ? undefined : api.getOptional(path)),
      create: () => api.put(path, { profile: employee.statutoryProfile }),
    });
  }
  return employment;
};

/** Who reports to whom: one manager per employment, found in its reporting history. */
const reportingLineSteps = async (context, employments, roster) => {
  const { api, ensure, isPlanned } = context;
  for (const employee of roster) {
    if (employee.managerNumber === undefined) continue;
    const employment = employments.get(employee.personNumber);
    const manager = employments.get(employee.managerNumber);
    await ensure(`manager of ${employee.externalEmployeeNumber}`, {
      find: async () =>
        isPlanned(employment) || isPlanned(manager)
          ? undefined
          : (
              (await api.get(
                `${V1}/employments/${employment.record.employmentId}/reporting-lines`,
              )) ?? []
            ).find((line) => line.managerEmploymentId === manager.record.employmentId),
      create: () =>
        api.post(`${V1}/employments/${employment.record.employmentId}/manager`, {
          managerEmploymentId: manager.record.employmentId,
          // Reporting starts when the later of the two joined.
          effectiveFrom: [employee.startDate, rosterStart(roster, employee.managerNumber)]
            .sort()
            .at(-1),
        }),
    });
  }
};

const rosterStart = (roster, personNumber) =>
  roster.find((one) => one.personNumber === personNumber).startDate;

/** A leave request found by employment, type and first day; raised, then submitted. */
const leaveRequestSteps = async (context, shared, employments) => {
  const { api, ensure, isPlanned, dataset } = context;
  for (const request of dataset.leaveRequests) {
    const employment = employments.get(request.personNumber);
    const leaveType = shared.leaveTypes[request.leaveCode];
    const label = `${request.leaveCode} request of ${request.personNumber} from ${request.fromDate}`;
    const find = async () =>
      isPlanned(employment) || isPlanned(leaveType)
        ? undefined
        : (
            await api.list(`${V1}/leave/requests`, {
              employmentId: employment.record.employmentId,
              leaveTypeId: leaveType.record.leaveTypeId,
            })
          ).find(
            (one) =>
              one.fromDate === request.fromDate &&
              !['withdrawn', 'cancelled', 'rejected'].includes(one.state),
          );
    const raised = await ensure(label, {
      find,
      create: () =>
        api.post(`${V1}/leave/requests`, {
          employmentId: employment.record.employmentId,
          leaveTypeId: leaveType.record.leaveTypeId,
          fromDate: request.fromDate,
          toDate: request.toDate,
        }),
    });
    // A draft consumes nothing and nobody sees it in a queue; submitting is what makes it real.
    if (raised.planned || raised.record.state === 'draft' || isDraft(raised.record)) {
      await ensure(`submit ${label}`, {
        find: async () => undefined,
        create: () =>
          api.post(`${V1}/leave/requests/${raised.record.leaveRequestId}/submission`, {
            expectedVersion: versionOf(raised.record),
          }),
      });
    }
  }
};

export const peopleSteps = async (context, shared, roster) => {
  const employments = new Map();
  for (const employee of roster) {
    employments.set(employee.personNumber, await employeeSteps(context, shared, employee));
  }
  if (roster.some((employee) => employee.managerNumber !== undefined)) {
    await reportingLineSteps(context, employments, roster);
  }
  if (context.dataset.leaveRequests.length > 0) {
    await leaveRequestSteps(context, shared, employments);
  }
};
