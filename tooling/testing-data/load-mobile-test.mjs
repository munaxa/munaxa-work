#!/usr/bin/env node
/**
 * Testing only: two people in the demo company (a manager and an employee who reports to him) with
 * Work app logins, a geofenced work site, weeks of attendance, leave, claims, a letter request and
 * finalised payroll for past months, all through the Work and Identity APIs as people would do it
 * (owner request, 4 Dec 2026, thread "Set up Work test employees and data").
 *
 * Four actors, each doing only what their role allows:
 *   - the loader account (LOADER_IDENTIFIER / LOADER_PASSWORD): HR, time and leave, payroll
 *     preparer. Creates the people, logins, site, history corrections, payroll periods and runs.
 *   - the approver account (APPROVER_IDENTIFIER, same password): payroll approver and attendance
 *     correction approver. Approves what the loader requested (self-approval is refused by Work).
 *   - the employee and the manager, signed in with their employment number and TEST_PASSWORD, as
 *     the Work app signs them in. They ask for leave and claims, and the manager decides.
 *
 * Back-dated clock times can only enter Work as approved attendance corrections: Work disbelieves a
 * device clock more than a day out (ADR-0052), so a punch for last month is never recorded as if it
 * happened then. The loader asks, the approver approves, and the history reads "from the previous
 * attendance system". Today and later are left for real clock-ins from the app.
 *
 * Idempotent: every record is looked for first, so a second run adds only what is missing.
 * Prints codes, counts and employment numbers; never a password, a token or a setup code.
 *
 *   WORK_BASE_URL=https://work.test.munaxa.com IDENTITY_ORGANISATION=munaxa-group \
 *   LOADER_IDENTIFIER=… LOADER_PASSWORD=… APPROVER_IDENTIFIER=… TEST_PASSWORD=… \
 *   SITE_LAT=31.95 SITE_LNG=35.91 node tooling/testing-data/load-mobile-test.mjs
 *
 * Optional: SITE_RADIUS (metres, default 200), HISTORY_FROM (default 2026-10-25),
 * HISTORY_TO (default yesterday), PAYROLL_MONTHS (default 2026-09,2026-10,2026-11),
 * ONLY (comma list of sections: people,logins,leave-types,site,attendance,leave,claims,letters,payroll,check).
 */

import { pathToFileURL } from 'node:url';

import { DEMO_DATASET } from './demo-dataset.mjs';
import { peopleSteps } from './employee-steps.mjs';
import { attendanceSteps, compensationSteps, leaveSteps, organizationSteps } from './load-steps.mjs';
import { admitMembers } from './admit-members.mjs';
import { ApiError, itemsOf, sanitize } from './work-client.mjs';

import { NATIVE_CLIENT, PEOPLE, V1, clientFor, identityPost, loadConfig } from './load-mobile-test-support.mjs';
import { historySections } from './load-mobile-test-history.mjs';
import { leaveTypeSections } from './load-mobile-test-leave-types.mjs';
import { requestSections } from './load-mobile-test-requests.mjs';

export { PEOPLE, loadConfig, simplePdf } from './load-mobile-test-support.mjs';

// ------------------------------------------------------------------------------------------------
// The load

export const run = async (config, io) => {
  const log = io.write;
  const outcome = { sections: {}, people: {} };
  const want = (section) => config.only.includes(section);
  const section = async (name, work) => {
    if (!want(name)) return;
    try {
      const result = await work();
      outcome.sections[name] = result ?? 'done';
      log(`section ${name}: ${JSON.stringify(result ?? 'done')}`);
    } catch (error) {
      outcome.sections[name] = `failed: ${sanitize(error.message)}`;
      log(`section ${name} FAILED: ${sanitize(error.message)}`);
    }
  };

  log('signing in the loader account (two-step)');
  const loader = await clientFor(config, io, config.loader, { needMfa: true });

  const counts = { created: 0, existing: 0 };
  const ensure = async (label, { find, create, conflictMeansExists = false }) => {
    const found = await find();
    if (found !== undefined) {
      counts.existing += 1;
      return { record: found, created: false };
    }
    try {
      const answer = await create();
      counts.created += 1;
      log(`created ${label}`);
      const record = (await find()) ?? answer ?? {};
      const key = Object.keys(record).find((name) => /Id$/.test(name));
      return {
        record: record.id !== undefined || key === undefined ? record : { ...record, id: record[key] },
        created: true,
      };
    } catch (error) {
      if (conflictMeansExists && error instanceof ApiError && error.status === 409) {
        counts.existing += 1;
        return { record: {}, created: false };
      }
      throw error;
    }
  };
  const dataset = { ...DEMO_DATASET, leaveRequests: [] };
  const context = {
    api: loader,
    ensure,
    dataset,
    isPlanned: () => false,
    options: { skipAttendancePolicy: true },
  };

  // --- People: the demo company's configuration is found (it exists), then the two people.
  const organization = await organizationSteps(context);
  const { leaveTypes } = await leaveSteps(context);
  const { schedule } = await attendanceSteps(context);
  const { components } = await compensationSteps(context);
  const shared = { ...organization, leaveTypes, schedule, components };

  const employmentOf = async (personNumber) => {
    const person = (await loader.list(`${V1}/people`, { term: personNumber })).find(
      (one) => one.personNumber === personNumber,
    );
    if (person === undefined) return undefined;
    return (await loader.list(`${V1}/employments`, { personId: person.personId }))[0];
  };

  await section('people', async () => {
    await peopleSteps(context, shared, PEOPLE);
    const manager = await employmentOf('demo-p-101');
    const boss = await employmentOf(PEOPLE[0].reportsToPersonNumber);
    if (boss !== undefined) {
      await ensure('manager of DEMO-1101', {
        find: async () =>
          ((await loader.get(`${V1}/employments/${manager.employmentId}/reporting-lines`)) ?? []).find(
            (line) => line.managerEmploymentId === boss.employmentId,
          ),
        create: () =>
          loader.post(`${V1}/employments/${manager.employmentId}/manager`, {
            managerEmploymentId: boss.employmentId,
            effectiveFrom: PEOPLE[0].startDate,
          }),
      });
    }
    return { ...counts };
  });

  const employments = {};
  for (const person of PEOPLE) {
    const employment = await employmentOf(person.personNumber);
    if (employment === undefined) throw new Error(`${person.externalEmployeeNumber} does not exist`);
    employments[person.key] = employment.employmentId;
  }
  const ids = [employments.manager, employments.employee];

  // --- Logins: employment number + setup code, then the person's own password via the app's routes.
  const accounts = {};
  await section('logins', async () => {
    if (!config.testPassword) throw new Error('TEST_PASSWORD is not set');
    const listed = await loader.get(`${V1}/identity/work-roles`);
    const roles = (listed?.roles ?? itemsOf(listed)).map((one) => one.key ?? one.roleKey ?? one);
    const managerRole = ['work-manager', 'work-testing-manager'].find((key) => roles.includes(key));
    const result = {};
    for (const person of PEOPLE) {
      const employmentId = employments[person.key];
      const login = await loader.post(`${V1}/identity/employee-logins`, {
        employmentId,
        displayName: person.displayName,
        locale: 'en',
      });
      const number = login.employeeNumber;
      accounts[person.key] = { identifier: number, password: config.testPassword };
      // Already set up by an earlier run? Then leave the password alone.
      const probe = await identityPost(config, io, '/api/auth/login', {
        identifier: number,
        password: config.testPassword,
        organisation: config.organisation,
      });
      let password = 'already set';
      if (probe.status !== 200) {
        // Identity spends one fresh confirmation per setup code: sign the loader in again first.
        const confirmed = await clientFor(config, io, config.loader, { needMfa: true, memory: loader.memory });
        const issued = await confirmed.post(`${V1}/identity/members/${login.membershipId}/setup-code`, {});
        io.secret(issued.code);
        const redeemed = await identityPost(config, io, '/api/auth/native/setup-code', {
          client_id: NATIVE_CLIENT,
          organization: config.organisation,
          employee_number: number,
          code: issued.code,
        });
        const redeemedBody = await redeemed.json().catch(() => ({}));
        if (redeemed.status !== 200) {
          throw new Error(`setup code for ${number} answered ${redeemed.status} ${redeemedBody.error ?? ''}`);
        }
        io.secret(redeemedBody.reset_token);
        const set = await identityPost(config, io, '/api/auth/native/password-reset/new-password', {
          client_id: NATIVE_CLIENT,
          organization: redeemedBody.organization ?? config.organisation,
          reset_token: redeemedBody.reset_token,
          password: config.testPassword,
        });
        const setBody = await set.json().catch(() => ({}));
        if (set.status !== 200) {
          throw new Error(
            `new password for ${number} answered ${set.status} ${setBody.error ?? ''} ${(setBody.violations ?? []).join(',')}`,
          );
        }
        password = 'set';
      }
      if (person.isManager && managerRole !== undefined) {
        await loader.put(`${V1}/identity/members/${login.membershipId}/work-roles/${managerRole}`, {});
      }
      result[person.key] = { employmentNumber: number, membershipId: login.membershipId, password };
      outcome.people[person.key] = { employmentNumber: number, employmentId };
    }
    result.managerRole = managerRole ?? `none found among ${roles.join(',')}`;
    return result;
  });

  // The people sign in as the app does (employment number, organisation, password).
  const personClient = async (key) => {
    if (accounts[key] === undefined) {
      const login = await loader.get(`${V1}/identity/employments/${employments[key]}/login`);
      const number = login.employeeNumber ?? login.identifier;
      accounts[key] = { identifier: number, password: config.testPassword };
      outcome.people[key] = { employmentNumber: number, employmentId: employments[key] };
    }
    return clientFor(config, io, accounts[key]);
  };
  const employee = want('leave') || want('claims') || want('letters') || want('attendance') || want('check')
    ? await personClient('employee').catch((error) => {
        log(`employee sign-in FAILED: ${sanitize(error.message)}`);
        return undefined;
      })
    : undefined;
  const manager = want('leave') || want('claims') || want('attendance') || want('check')
    ? await personClient('manager').catch((error) => {
        log(`manager sign-in FAILED: ${sanitize(error.message)}`);
        return undefined;
      })
    : undefined;
  // The approver is a member of the demo tenant like any member HR admits (by account sub).
  if (config.approverSub && (want('attendance') || want('payroll'))) {
    await admitMembers(loader, [config.approverSub], { dryRun: false, counts: { created: 0, existing: 0 }, write: log });
  }
  const approver =
    config.approver && (want('attendance') || want('payroll'))
      ? await clientFor(config, io, config.approver, { needMfa: true }).catch((error) => {
          log(`approver sign-in FAILED: ${sanitize(error.message)}`);
          return undefined;
        })
      : undefined;

  const ctx = { config, io, log, outcome, want, section, loader, employments, ids, employee, manager, approver, leaveTypes, accounts };
  await leaveTypeSections(ctx);
  await historySections(ctx);
  await requestSections(ctx);
  log(`RESULT ${JSON.stringify(outcome)}`);
  return outcome;
};

export const main = async (env = process.env) => {
  const secrets = [env.LOADER_PASSWORD, env.TEST_PASSWORD, env.APPROVER_PASSWORD].filter(Boolean);
  const clean = (text) =>
    secrets.reduce((out, secret) => out.split(secret).join('[redacted]'), sanitize(String(text)));
  try {
    const config = loadConfig(env);
    await run(config, {
      fetch: globalThis.fetch,
      write: (line) => process.stdout.write(`${clean(line)}\n`),
      secret: (value) => value && secrets.push(value),
    });
    return 0;
  } catch (error) {
    process.stderr.write(`load-mobile-test: ${clean(error instanceof Error ? error.message : error)}\n`);
    return 1;
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then((code) => {
    process.exitCode = code;
  });
}
