/**
 * Sections of load-mobile-test.mjs: claims, letters, payroll and the final check.
 */
import { V1, idOf, upload, versionOf } from './load-mobile-test-support.mjs';
import { PAYROLL_GROUP, payrollPeriod } from './demo-company.mjs';
import { itemsOf } from './work-client.mjs';

export const requestSections = async (ctx) => {
  const { config, log, outcome, section, loader, ids, employee, manager, approver } = ctx;
  // --- Claims: overtime and expenses with receipts.
  await section('claims', async () => {
    if (employee === undefined) throw new Error('employee not signed in');
    let types = itemsOf(await employee.get(`${V1}/me/leave/claim-types`));
    if (!types.some((one) => one.code === 'overtime-working-day') || !types.some((one) => one.code === 'business-travel')) {
      await loader.post(`${V1}/leave/claim-types/usual`, {});
      types = itemsOf(await employee.get(`${V1}/me/leave/claim-types`));
    }
    const typeId = (code) => idOf(types.find((one) => one.code === code), 'claimTypeId', 'id');
    const plan = [
      { code: 'overtime-working-day', workDate: '2026-11-12', startTime: '16:30', endTime: '18:30', note: 'Month-end inventory reconciliation', decide: 'approved' },
      { code: 'vehicle-fuel', workDate: '2026-11-05', amount: '20.000', note: 'Fuel for the site visit to the Zarqa warehouse', receipt: ['Fuel receipt', 'Total Jordan - Zarqa station', '5 Nov 2026', 'Unleaded 95: 20.000 JOD'], decide: 'approved' },
      { code: 'hospitality', workDate: '2026-11-19', amount: '48.750', note: 'Lunch with supplier', receipt: ['Restaurant receipt', 'Sufra Restaurant, Rainbow Street', '19 Nov 2026', 'Total: 48.750 JOD'], decide: 'rejected', comment: 'Supplier lunches need pre-approval' },
      { code: 'overtime-working-day', workDate: '2026-12-01', startTime: '16:30', endTime: '18:30', note: 'Preparing the December delivery schedule' },
      { code: 'business-travel', workDate: '2026-11-25', amount: '35.500', note: 'Taxi to and from the Aqaba client meeting', receipt: ['Taxi receipts', 'Careem rides 25 Nov 2026', 'Amman - Airport - Aqaba office and back', 'Total: 35.500 JOD'] },
    ];
    const result = { raised: 0, decided: 0, existing: 0 };
    for (const item of plan) {
      const claimTypeId = typeId(item.code);
      if (claimTypeId === undefined) {
        result[`${item.code} ${item.workDate}`] = 'no such claim type';
        continue;
      }
      let claim = itemsOf(await employee.get(`${V1}/me/leave/claims`)).find(
        (one) => one.claimTypeId === claimTypeId && one.workDate === item.workDate && one.state !== 'withdrawn',
      );
      if (claim === undefined) {
        const attachmentId = item.receipt ? await upload(employee, `${item.receipt[0]}.pdf`, item.receipt) : undefined;
        claim = await employee.post(`${V1}/me/leave/claims`, {
          claimTypeId,
          workDate: item.workDate,
          ...(item.startTime ? { startTime: item.startTime, endTime: item.endTime } : {}),
          ...(item.amount ? { amount: item.amount } : {}),
          note: item.note,
          ...(attachmentId ? { attachmentId } : {}),
        });
        result.raised += 1;
      } else result.existing += 1;
      const claimId = idOf(claim, 'claimId', 'id');
      if (item.decide && manager !== undefined) {
        const seen = itemsOf(await manager.get(`${V1}/my-team/leave/claims`)).find((one) => one.claimId === claimId);
        if (seen !== undefined && !['approved', 'rejected', 'withdrawn'].includes(seen.state)) {
          await manager.post(`${V1}/my-team/leave/claims/${claimId}/decision`, {
            expectedVersion: versionOf(seen),
            decision: item.decide,
            comment: item.comment ?? 'Approved.',
          });
          result.decided += 1;
        }
        // Claims go to the line manager, then HR (CLAIM_STEPS). HR finishes the approved ones.
        if (item.decide === 'approved') {
          const atHr = itemsOf(await loader.get(`${V1}/leave/claims?state=pending_approval`)).find(
            (one) => one.claimId === claimId && one.awaiting === 'hr',
          );
          if (atHr !== undefined) {
            await loader.post(`${V1}/leave/claims/${claimId}/decision`, {
              expectedVersion: versionOf(atHr),
              decision: 'approved',
              comment: 'Receipt checked; added to the next payroll.',
            });
            result.decided += 1;
          }
        }
      }
      const final = itemsOf(await employee.get(`${V1}/me/leave/claims`)).find((one) => one.claimId === claimId);
      result[`${item.code} ${item.workDate}`] = final?.state ?? 'unknown';
    }
    return result;
  });

  // --- Letters: one request, if HR offers any letter type to employees.
  await section('letters', async () => {
    if (employee === undefined) throw new Error('employee not signed in');
    const mine = await employee.get(`${V1}/me/letters`);
    const types = mine?.types ?? [];
    if (types.length === 0) return { offered: 0, note: 'HR offers no letter type to employees yet' };
    const open = (mine?.requests ?? []).find((one) => !['cancelled', 'rejected', 'issued'].includes(one.state));
    if (open !== undefined) return { offered: types.length, existing: open.state };
    const pick =
      types.find((one) => /salary|employment|experience/i.test(JSON.stringify(one.name ?? one))) ?? types[0];
    const asked = await employee.post(`${V1}/me/letters/requests`, {
      letterTemplateId: idOf(pick, 'letterTemplateId', 'id'),
      locale: 'en',
      purpose: 'Opening a bank account',
      addressee: 'Arab Bank',
    });
    return { offered: types.length, requested: asked?.state ?? 'requested' };
  });

  // --- Payroll: past months calculated by the preparer, approved and finalised by the approver.
  await section('payroll', async () => {
    if (approver === undefined) throw new Error('no approver account signed in');
    const group = (await loader.list(`${V1}/payroll/groups`)).find((one) => one.code === PAYROLL_GROUP.code);
    if (group === undefined) throw new Error('demo payroll group not found');
    const result = {};
    for (const month of config.payrollMonths) {
      const definition = payrollPeriod(month);
      const findPeriod = async () =>
        (await loader.list(`${V1}/payroll/periods`)).find(
          (one) => one.code === definition.code && one.payrollGroupId === group.payrollGroupId,
        );
      let period = await findPeriod();
      if (period === undefined) {
        await loader.post(`${V1}/payroll/periods`, { ...definition, payrollGroupId: group.payrollGroupId });
        period = await findPeriod();
      }
      if (period.status === 'draft') {
        await loader.post(`${V1}/payroll/periods/${period.payrollPeriodId}/status`, {
          status: 'open',
          expectedVersion: versionOf(period),
        });
      }
      const runs = itemsOf(await loader.get(`${V1}/payroll/runs?size=200`)).filter(
        (one) => one.payrollPeriodId === period.payrollPeriodId && one.status !== 'reversed',
      );
      let runRecord = runs.find((one) => one.status === 'finalized');
      if (runRecord !== undefined) {
        result[month] = 'finalized already';
        continue;
      }
      runRecord = runs[0];
      let calculated;
      for (let round = 0; round < 20; round += 1) {
        calculated = await loader.post(`${V1}/payroll/runs/calculation`, {
          payrollPeriodId: period.payrollPeriodId,
          ...(runRecord ? { payrollRunId: idOf(runRecord, 'payrollRunId', 'id') } : {}),
          employmentIds: ids,
        });
        runRecord = calculated;
        if (calculated.complete) break;
      }
      const runId = calculated.payrollRunId;
      if (calculated.exceptionCount > 0) {
        const exceptions = itemsOf(await loader.get(`${V1}/payroll/runs/${runId}/exceptions`));
        result[month] = { status: calculated.status, exceptions: exceptions.map((one) => one.code ?? one.reason ?? one.kind).slice(0, 5) };
        continue;
      }
      let current = await approver.get(`${V1}/payroll/runs/${runId}`);
      if ((current.run ?? current).status === 'calculated') {
        await approver.post(`${V1}/payroll/runs/${runId}/approval`, { comment: `${month} payroll checked against the attendance and leave records.` });
      }
      current = await approver.get(`${V1}/payroll/runs/${runId}`);
      if ((current.run ?? current).status === 'approved') {
        await approver.post(`${V1}/payroll/runs/${runId}/finalization`, {});
      }
      current = await approver.get(`${V1}/payroll/runs/${runId}`);
      result[month] = { status: (current.run ?? current).status, results: calculated.resultCount };
    }
    return result;
  });

  // --- What the two people now see in the app.
  await section('check', async () => {
    const result = {};
    if (employee !== undefined) {
      const slips = itemsOf(await employee.get(`${V1}/me/payroll/payslips`));
      const attendance = await employee.get(`${V1}/me/attendance`);
      result.employee = {
        payslips: slips.length,
        locationRequired: attendance?.locationRequired,
        leaveRequests: itemsOf(await employee.get(`${V1}/me/leave/requests`)).length,
        claims: itemsOf(await employee.get(`${V1}/me/leave/claims`)).length,
      };
    }
    if (manager !== undefined) {
      const team = itemsOf(await manager.get(`${V1}/my-team/leave/requests`));
      const claims = itemsOf(await manager.get(`${V1}/my-team/leave/claims`));
      result.manager = {
        payslips: itemsOf(await manager.get(`${V1}/me/payroll/payslips`)).length,
        teamLeaveRequests: team.length,
        teamLeaveAwaiting: team.filter((one) => !['approved', 'rejected', 'withdrawn', 'cancelled'].includes(one.state)).length,
        teamClaimsAwaiting: claims.filter((one) => !['approved', 'rejected', 'withdrawn'].includes(one.state)).length,
      };
    }
    return result;
  });

};
