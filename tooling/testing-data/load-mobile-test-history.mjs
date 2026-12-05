/**
 * Sections of load-mobile-test.mjs: the geofenced site, attendance history and leave.
 */
import { V1, ammanInstant, datesBetween, holidays, idOf, isWorkingDay, noise, upload, versionOf } from './load-mobile-test-support.mjs';
import { itemsOf, sanitize } from './work-client.mjs';

export const historySections = async (ctx) => {
  const { config, log, section, loader, employments, ids, employee, manager, approver, leaveTypes } = ctx;
  // --- Work site with a geofence, and both people tied to it.
  await section('site', async () => {
    const { name, latitude, longitude, radiusMetres } = config.site;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error('SITE_LAT/SITE_LNG not set');
    const listed = await loader.get(`${V1}/attendance/work-sites`);
    const sites = (listed?.sites ?? itemsOf(listed)).filter((one) => one.name === name);
    // Keep one site of this name (the newest); an earlier run's duplicates are switched off.
    sites.sort((a, b) => String(b.id).localeCompare(String(a.id)));
    let site = sites[0];
    for (const extra of sites.slice(1)) {
      if (!extra.active) continue;
      await loader.put(`${V1}/attendance/work-sites/${extra.id}`, {
        expectedVersion: extra.version, name: extra.name, latitude: extra.latitude,
        longitude: extra.longitude, radiusMetres: extra.radiusMetres, active: false,
      });
      log(`switched off duplicate site ${extra.id}`);
    }
    if (site === undefined) {
      site = await loader.post(`${V1}/attendance/work-sites`, { name, latitude, longitude, radiusMetres });
    } else if (
      site.latitude !== latitude || site.longitude !== longitude || site.radiusMetres !== radiusMetres || !site.active
    ) {
      site = (await loader.put(`${V1}/attendance/work-sites/${site.id}`, {
        expectedVersion: site.version, name, latitude, longitude, radiusMetres, active: true,
      })) ?? site;
    }
    const siteId = idOf(site, 'siteId', 'workSiteId', 'id');
    for (const employmentId of ids) {
      await loader.put(`${V1}/attendance/work-sites/people/${employmentId}`, { choice: 'site', siteId });
    }
    return { siteId, radiusMetres };
  });

  // --- Leave plan, shared by the attendance history (no punches on leave days).
  const LEAVE = {
    employee: [
      { code: 'demo-annual', from: '2026-11-09', to: '2026-11-10', decide: 'approved', note: 'Family visit to Irbid' },
      { code: 'demo-sick', from: '2026-11-18', to: '2026-11-18', document: ['Medical report', 'Patient: Reem Haddadin', 'Date: 18 November 2026', 'Diagnosis: acute tonsillitis', 'Rest advised: 1 day', 'Dr. Samer Khalil - Al Khalidi Medical Center'], note: 'Tonsillitis, doctor advised one day of rest' },
      { code: 'demo-annual', from: '2026-12-14', to: '2026-12-14', decide: 'rejected', note: 'Personal errand', comment: 'Stock count that day; please pick another day' },
      { code: 'demo-annual', from: '2026-12-21', to: '2026-12-23', document: ['Flight booking confirmation', 'Passenger: Reem Haddadin', 'Royal Jordanian RJ 503 Amman - Cairo, 21 Dec 2026', 'Return RJ 504 Cairo - Amman, 23 Dec 2026', 'Booking reference: QX7M2L'], note: 'Trip to Cairo for my sister\'s wedding' },
      { code: 'demo-annual', from: '2026-12-28', to: '2026-12-28', note: 'Year-end personal day' },
    ],
    manager: [{ code: 'demo-annual', from: '2026-11-23', to: '2026-11-23', hrDecide: 'approved', note: 'Car registration renewal' }],
  };
  const onLeave = (key, date) =>
    LEAVE[key].some((one) => one.decide !== 'rejected' && date >= one.from && date <= one.to);

  // --- Attendance history as approved corrections, and one the employee asks for herself.
  await section('attendance', async () => {
    // Each person asks for their own past clock times (as after moving from the old system) and HR
    // approves them: the requester and the approver are different people, so no self-approval.
    const requesterOf = { employee, manager };
    const decider = approver ?? loader;
    const days = datesBetween(config.historyFrom, config.historyTo).filter(
      (date) => isWorkingDay(date) && !holidays.has(date),
    );
    const existing = itemsOf(await loader.list(`${V1}/attendance/corrections`)).filter((one) =>
      ids.includes(one.employmentId),
    );
    // The correction view carries no proposed kind; the proposed instant is unique per punch.
    const has = (employmentId, date, kind, at) =>
      existing.some(
        (one) =>
          one.employmentId === employmentId &&
          one.attendanceDate === date &&
          (at === undefined ? one.reasonCode === 'forgot-to-clock-out' : Date.parse(one.proposedOccurredAt) === Date.parse(at)) &&
          !['rejected', 'withdrawn'].includes(one.state),
      );
    const result = { requested: 0, approved: 0, skipped: 0, refused: 0 };
    const absent = { employee: ['2026-11-26'] };
    const forgotOut = { employee: ['2026-12-02'] };
    for (const key of ['manager', 'employee']) {
      const employmentId = employments[key];
      for (const date of days) {
        if (onLeave(key, date) || (absent[key] ?? []).includes(date)) continue;
        const r = (salt) => noise(`${key}|${date}|${salt}`);
        const late = key === 'employee' && r('late') < 0.12;
        const inMinutes = key === 'manager'
          ? 7 * 60 + 38 + Math.floor(r('in') * 22)
          : late ? 8 * 60 + 22 + Math.floor(r('in') * 20) : 7 * 60 + 47 + Math.floor(r('in') * 20);
        const overtime = key === 'employee' && ['2026-11-12', '2026-12-01'].includes(date);
        const outMinutes = overtime
          ? 18 * 60 + 31 + Math.floor(r('out') * 6)
          : key === 'manager'
            ? 16 * 60 + 8 + Math.floor(r('out') * 50)
            : 16 * 60 + 1 + Math.floor(r('out') * 24);
        const punches = [['clock_in', inMinutes]];
        if (!(forgotOut[key] ?? []).includes(date)) punches.push(['clock_out', outMinutes]);
        for (const [kind, minutes] of punches) {
          if (has(employmentId, date, kind, ammanInstant(date, minutes))) {
            result.skipped += 1;
            continue;
          }
          try {
            const requester = requesterOf[key] ?? loader;
            const asked = await requester.post(`${V1}/attendance/corrections`, {
              employmentId,
              attendanceDate: date,
              kind: 'add_event',
              proposedKind: kind,
              proposedOccurredAt: ammanInstant(date, minutes),
              reasonCode: 'previous-system',
              justification: 'Clock time from the previous attendance system, before the Munaxa Work app.',
            });
            result.requested += 1;
            void asked;
          } catch (error) {
            result.refused += 1;
            if (result.refused <= 5) log(`correction ${date} ${kind} refused: ${sanitize(error.message)}`);
          }
        }
      }
    }
    // HR decides every history request still waiting, with the version it was read at.
    const waiting = itemsOf(await loader.list(`${V1}/attendance/corrections`)).filter(
      (one) => ids.includes(one.employmentId) && one.reasonCode === 'previous-system' &&
        ['pending', 'pending_approval', 'requested', 'submitted'].includes(one.state),
    );
    result.states = [...new Set(existing.map((one) => one.state))].join(',');
    for (const one of waiting) {
      try {
        await decider.post(`${V1}/attendance/corrections/${one.correctionId}/decision`, {
          expectedVersion: versionOf(one),
          approve: true,
          note: 'Matches the previous system export.',
        });
        result.approved += 1;
      } catch (error) {
        result.refused += 1;
        if (result.refused <= 5) log(`decision ${one.attendanceDate} refused: ${sanitize(error.message)}`);
      }
    }
    // The employee forgot to clock out on 2 Dec and asks for it herself: waits for approval.
    if (employee !== undefined && !has(employments.employee, '2026-12-02', 'clock_out', undefined)) {
      try {
        await employee.post(`${V1}/attendance/corrections`, {
          employmentId: employments.employee,
          attendanceDate: '2026-12-02',
          kind: 'add_event',
          proposedKind: 'clock_out',
          proposedOccurredAt: ammanInstant('2026-12-02', 16 * 60 + 12),
          reasonCode: 'forgot-to-clock-out',
          justification: 'I left at 16:12 and forgot to clock out in the app.',
        });
        result.pendingOwnCorrection = 1;
      } catch (error) {
        log(`own correction refused: ${sanitize(error.message)}`);
      }
    }
    for (const employmentId of ids) {
      try {
        await loader.post(`${V1}/attendance/recalculation`, { employmentId, limit: 200 });
      } catch (error) {
        log(`recalculation refused: ${sanitize(error.message)}`);
      }
    }
    return result;
  });

  await section('leave', async () => {
    if (employee === undefined) throw new Error('employee not signed in');
    const result = { raised: 0, submitted: 0, decided: 0, existing: 0 };
    const types = itemsOf(await employee.get(`${V1}/me/leave/types`));
    const typeId = (code) => idOf(types.find((one) => one.code === code), 'leaveTypeId', 'id') ?? leaveTypes[code]?.record?.leaveTypeId;
    const plan = [
      ...LEAVE.employee.map((one) => ({ ...one, who: 'employee', client: employee })),
      ...(manager === undefined ? [] : LEAVE.manager.map((one) => ({ ...one, who: 'manager', client: manager }))),
    ];
    for (const item of plan) {
      const leaveTypeId = typeId(item.code);
      const mine = itemsOf(await item.client.get(`${V1}/me/leave/requests`));
      let request = mine.find(
        (one) => one.fromDate === item.from && (one.leaveTypeId === undefined || one.leaveTypeId === leaveTypeId) &&
          !['withdrawn', 'cancelled'].includes(one.state),
      );
      if (request !== undefined) {
        result.existing += 1;
      } else {
        const attachmentId = item.document ? await upload(item.client, `${item.document[0]}.pdf`, item.document) : undefined;
        request = await item.client.post(`${V1}/me/leave/requests`, {
          leaveTypeId,
          fromDate: item.from,
          toDate: item.to,
          justification: item.note,
          ...(attachmentId ? { attachmentId } : {}),
        });
        result.raised += 1;
      }
      const requestId = idOf(request, 'leaveRequestId', 'id');
      request = (await item.client.get(`${V1}/me/leave/requests/${requestId}`)) ?? request;
      if (request.state === 'draft') {
        request = (await item.client.post(`${V1}/me/leave/requests/${requestId}/submission`, {
          expectedVersion: versionOf(request),
        })) ?? request;
        result.submitted += 1;
        request = (await item.client.get(`${V1}/me/leave/requests/${requestId}`)) ?? request;
      }
      const pending = ['submitted', 'pending_approval'].includes(request.state);
      if (item.decide && pending && manager !== undefined) {
        const team = await manager.get(`${V1}/my-team/leave/requests/${requestId}`);
        const seen = team?.request ?? team ?? request;
        await manager.post(`${V1}/my-team/leave/requests/${requestId}/decision`, {
          expectedVersion: versionOf(seen),
          decision: item.decide,
          comment: item.comment ?? (item.decide === 'approved' ? 'Approved, enjoy your time off.' : undefined),
        });
        result.decided += 1;
      }
      if (item.hrDecide && pending) {
        const hr = await loader.get(`${V1}/leave/requests/${requestId}`);
        const seen = hr?.request ?? hr ?? request;
        await loader.post(`${V1}/leave/requests/${requestId}/decision`, {
          expectedVersion: versionOf(seen),
          decision: item.hrDecide,
          comment: 'Approved by HR on behalf of the operations manager.',
        });
        result.decided += 1;
      }
      const final = (await item.client.get(`${V1}/me/leave/requests/${requestId}`)) ?? request;
      result[`${item.who} ${item.code} ${item.from}`] = final.state;
    }
    return result;
  });

};
