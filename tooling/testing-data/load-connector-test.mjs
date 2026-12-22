#!/usr/bin/env node
/**
 * Testing only: 101 employees AMCO100 to AMCO200 in the demo company, so the fingerprint
 * Attendance Connector on a real site can be tried with many people (owner request, 22 Dec 2026,
 * thread "Test the fingerprint connector with 100 employees").
 *
 * Each person gets what a real employee has: a name in English and Arabic, a birth date, a work
 * e-mail at example.test (never delivered), an active permanent employment whose employee number
 * is the company's own number (AMCO100 ...) so the connector matches the device's CardID exactly,
 * a department and position, a contract, leave balances, the Sunday to Thursday schedule, basic,
 * housing and transport pay, and a Jordan payroll profile. No logins: the connector does not need
 * them, and each setup code needs its own fresh two-step confirmation.
 *
 * The names are made up ("Connector Test 100"); no real person's data is used.
 * Idempotent: every record is looked for first, so a second run adds only what is missing.
 *
 *   WORK_BASE_URL=https://work.test.munaxa.com IDENTITY_ORGANISATION=munaxa-group \
 *   LOADER_IDENTIFIER=… LOADER_PASSWORD=… node tooling/testing-data/load-connector-test.mjs
 *
 * Optional: FIRST (default 100), LAST (default 200), PREFIX_NUMBER (default AMCO).
 */

import { pathToFileURL } from 'node:url';

import { DEMO_DATASET, POSITIONS } from './demo-dataset.mjs';
import { peopleSteps } from './employee-steps.mjs';
import {
  attendanceSteps,
  compensationSteps,
  leaveSteps,
  organizationSteps,
} from './load-steps.mjs';
import { ApiError, sanitize } from './work-client.mjs';
import { V1, clientFor, loadConfig } from './load-mobile-test-support.mjs';

/** Positions that are not a department's manager, taken in turn. */
const POSITION_KEYS = [
  'warehouse-officer',
  'operations-coordinator',
  'sales-representative',
  'accountant',
  'it-support',
  'hr-specialist',
  'software-developer',
  'operations-supervisor',
];

const pad = (value, size) => String(value).padStart(size, '0');

/** The roster: one employee per number, in the shape employee-steps.mjs creates. */
export const connectorRoster = ({ first = 100, last = 200, prefix = 'AMCO' } = {}) => {
  const positions = new Map(POSITIONS.map((one) => [one.code, one]));
  const roster = [];
  for (let n = first; n <= last; n += 1) {
    const index = n - first;
    const positionKey = POSITION_KEYS[index % POSITION_KEYS.length];
    const positionCode = `${DEMO_DATASET.prefix}-pos-${positionKey}`;
    const basic = 450 + (index % 12) * 50;
    const family = index % 3 === 0;
    roster.push({
      index,
      personNumber: `${prefix.toLowerCase()}-p-${n}`,
      employmentNumber: `${prefix}${n}`,
      externalEmployeeNumber: `${prefix}${n}`,
      legalName: { en: `Connector Test ${n}`, ar: `موظف تجربة ${n}` },
      dateOfBirth: `${1975 + (index % 25)}-${pad((index % 12) + 1, 2)}-${pad((index % 27) + 1, 2)}`,
      email: `${prefix.toLowerCase()}${n}@example.test`,
      employmentTypeCode: 'permanent',
      startDate: `${2019 + (index % 7)}-${pad((index % 12) + 1, 2)}-01`,
      departmentCode: positions.get(positionCode).departmentCode,
      positionCode,
      positionKey,
      isManager: false,
      pay: {
        basic: String(basic * 1000),
        housing: String(Math.round((basic * 0.2) / 5) * 5 * 1000),
        transport: '40000',
      },
      statutoryProfile: {
        residency: 'resident',
        nationality: 'jordanian',
        familyStatusCertificateFiled: family,
        claimsDependantsExemption: family,
        ssc: { category: 'private_sector' },
      },
    });
  }
  return roster;
};

export const run = async (config, io, roster) => {
  const log = io.write;
  log(`signing in the loader account (two-step); ${roster.length} employees to check`);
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
        record:
          record.id !== undefined || key === undefined ? record : { ...record, id: record[key] },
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
  const context = {
    api: loader,
    ensure,
    dataset: { ...DEMO_DATASET, leaveRequests: [] },
    isPlanned: () => false,
    options: { skipAttendancePolicy: true },
  };

  // The demo company's configuration exists already: these find it.
  const organization = await organizationSteps(context);
  const { leaveTypes } = await leaveSteps(context);
  const { schedule } = await attendanceSteps(context);
  const { components } = await compensationSteps(context);
  const shared = { ...organization, leaveTypes, schedule, components };

  // In batches, so a stop part way still leaves whole people and a re-run carries on.
  const BATCH = 10;
  for (let at = 0; at < roster.length; at += BATCH) {
    const batch = roster.slice(at, at + BATCH);
    await peopleSteps(context, shared, batch);
    log(
      `people ${batch[0].employmentNumber}..${batch.at(-1).employmentNumber}: ${JSON.stringify(counts)}`,
    );
  }

  // Check: every number is an active employment with that exact employee number.
  let found = 0;
  const missing = [];
  for (const employee of roster) {
    const person = (await loader.list(`${V1}/people`, { term: employee.personNumber })).find(
      (one) => one.personNumber === employee.personNumber,
    );
    const employment =
      person === undefined
        ? undefined
        : (await loader.list(`${V1}/employments`, { personId: person.personId }))[0];
    if (
      employment?.employmentNumber === employee.employmentNumber &&
      employment.status === 'active'
    ) {
      found += 1;
    } else {
      missing.push(
        `${employee.employmentNumber}:${employment?.employmentNumber ?? 'none'}:${employment?.status ?? '-'}`,
      );
    }
  }
  const outcome = { ...counts, checked: roster.length, activeWithNumber: found, problems: missing };
  log(`RESULT ${JSON.stringify(outcome)}`);
  return outcome;
};

export const main = async (env = process.env) => {
  const secrets = [env.LOADER_PASSWORD].filter(Boolean);
  const clean = (text) =>
    secrets.reduce((out, secret) => out.split(secret).join('[redacted]'), sanitize(String(text)));
  try {
    const config = loadConfig(env);
    const roster = connectorRoster({
      first: Number(env.FIRST || 100),
      last: Number(env.LAST || 200),
      prefix: env.PREFIX_NUMBER || 'AMCO',
    });
    const outcome = await run(
      config,
      {
        fetch: globalThis.fetch,
        write: (line) => process.stdout.write(`${clean(line)}\n`),
        secret: (value) => value && secrets.push(value),
      },
      roster,
    );
    return outcome.problems.length === 0 ? 0 : 1;
  } catch (error) {
    process.stderr.write(
      `load-connector-test: ${clean(error instanceof Error ? error.message : error)}\n`,
    );
    return 1;
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then((code) => {
    process.exitCode = code;
  });
}
