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
 * ONLY (comma list of sections: people,logins,site,attendance,leave,claims,letters,payroll,check).
 */

import { pathToFileURL } from 'node:url';

import { DEMO_DATASET } from './demo-dataset.mjs';
import { PAYROLL_GROUP, payrollPeriod } from './demo-company.mjs';
import { peopleSteps } from './employee-steps.mjs';
import { attendanceSteps, compensationSteps, leaveSteps, organizationSteps } from './load-steps.mjs';
import { admitMembers } from './admit-members.mjs';
import { answerChallenge, cookieValue, totp, totpParameters } from './second-factor.mjs';
import { guardTargets } from './target-guard.mjs';
import { ApiError, TENANT_HEADER, createWorkClient, itemsOf, sanitize } from './work-client.mjs';

const V1 = '/api/v1';
const SESSION_COOKIE = '__Host-mx_session';
const ZONE_OFFSET_HOURS = 3; // Asia/Amman, UTC+3 all year since 2022.
const NATIVE_CLIENT = 'work-mobile';

/** The two people. Shapes follow demo-dataset.mjs ROSTER so employee-steps.mjs can create them. */
export const PEOPLE = [
  {
    key: 'manager',
    personNumber: 'demo-p-101',
    externalEmployeeNumber: 'DEMO-1101',
    legalName: { en: 'Yazan Qudah', ar: 'يزن القضاة' },
    displayName: 'Yazan Qudah',
    dateOfBirth: '1986-04-11',
    email: 'yazan.qudah@example.test',
    employmentTypeCode: 'permanent',
    startDate: '2021-03-07',
    departmentCode: 'demo-ops',
    positionCode: 'demo-pos-operations-supervisor',
    positionKey: 'operations-supervisor',
    isManager: true,
    pay: { basic: '1100000', housing: '220000', transport: '100000' },
    statutoryProfile: {
      residency: 'resident',
      nationality: 'jordanian',
      familyStatusCertificateFiled: true,
      claimsDependantsExemption: true,
      ssc: { category: 'private_sector' },
    },
    // Reports to the demo company's operations manager.
    reportsToPersonNumber: 'demo-p-014',
  },
  {
    key: 'employee',
    personNumber: 'demo-p-102',
    externalEmployeeNumber: 'DEMO-1102',
    legalName: { en: 'Reem Haddadin', ar: 'ريم حدادين' },
    displayName: 'Reem Haddadin',
    dateOfBirth: '1995-10-23',
    email: 'reem.haddadin@example.test',
    employmentTypeCode: 'permanent',
    startDate: '2023-08-06',
    departmentCode: 'demo-ops',
    positionCode: 'demo-pos-operations-coordinator',
    positionKey: 'operations-coordinator',
    isManager: false,
    pay: { basic: '650000', housing: '130000', transport: '40000' },
    statutoryProfile: {
      residency: 'resident',
      nationality: 'jordanian',
      familyStatusCertificateFiled: false,
      claimsDependantsExemption: false,
      ssc: { category: 'private_sector' },
    },
    managerNumber: 'demo-p-101',
  },
];

const SECTIONS = ['people', 'logins', 'site', 'attendance', 'leave', 'claims', 'letters', 'payroll', 'check'];

// ------------------------------------------------------------------------------------------------
// Small helpers

const pad = (value, size = 2) => String(value).padStart(size, '0');
const versionOf = (record) => (typeof record?.version === 'number' ? record.version : 1);
const idOf = (record, ...names) => names.map((name) => record?.[name]).find((v) => v !== undefined);

/** Every civil date from `from` to `to`, inclusive. */
const datesBetween = (from, to) => {
  const out = [];
  for (let at = new Date(`${from}T00:00:00Z`); at <= new Date(`${to}T00:00:00Z`); ) {
    out.push(at.toISOString().slice(0, 10));
    at = new Date(at.getTime() + 86_400_000);
  }
  return out;
};
const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 Sunday .. 6 Saturday
const isWorkingDay = (date) => [0, 1, 2, 3, 4].includes(weekday(date));
const holidays = new Set(DEMO_DATASET.calendar?.holidays?.map((one) => one.onDate) ?? []);

/** A local Amman wall-clock time on a date, as an ISO instant. */
const ammanInstant = (date, minutes) => {
  const utcMinutes = minutes - ZONE_OFFSET_HOURS * 60;
  const at = new Date(`${date}T00:00:00Z`).getTime() + utcMinutes * 60_000;
  return new Date(at).toISOString();
};

/** A stable pseudo-random number in [0, 1) for a key, so a re-run produces the same times. */
const noise = (key) => {
  let hash = 2166136261;
  for (const character of key) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10_000) / 10_000;
};

/** A one-page PDF with a few lines of text: enough for Work's type check and a readable preview. */
export const simplePdf = (lines) => {
  const escape = (text) => text.replace(/[\\()]/g, (c) => `\\${c}`);
  const stream = [
    'BT /F1 14 Tf 60 780 Td 18 TL',
    ...lines.map((line, index) => `${index === 0 ? '' : 'T* '}(${escape(line)}) Tj`),
    'ET',
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((offset) => `${pad(offset, 10)} 00000 n \n`).join('');
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
};

// ------------------------------------------------------------------------------------------------
// Configuration

export const loadConfig = (env) => {
  const missing = ['WORK_BASE_URL', 'IDENTITY_ORGANISATION', 'LOADER_IDENTIFIER', 'LOADER_PASSWORD'].filter(
    (name) => !env[name],
  );
  if (missing.length > 0) throw new Error(`Missing inputs: ${missing.join(', ')}`);
  const work = env.WORK_BASE_URL.replace(/\/+$/, '');
  guardTargets([work], env.TARGET_CONFIRM || undefined);
  const yesterday = new Date(Date.now() + ZONE_OFFSET_HOURS * 3_600_000 - 86_400_000)
    .toISOString()
    .slice(0, 10);
  return {
    api: work,
    identity: work,
    identityOrigin: new URL(work).origin,
    organisation: env.IDENTITY_ORGANISATION,
    tenantId: env.WORK_TENANT_ID || undefined,
    loader: { identifier: env.LOADER_IDENTIFIER, password: env.LOADER_PASSWORD },
    approver: env.APPROVER_IDENTIFIER
      ? { identifier: env.APPROVER_IDENTIFIER, password: env.APPROVER_PASSWORD || env.LOADER_PASSWORD }
      : undefined,
    testPassword: env.TEST_PASSWORD || undefined,
    approverSub: env.APPROVER_SUB || undefined,
    site: {
      name: env.SITE_NAME || 'Amman office (test site)',
      latitude: env.SITE_LAT === undefined ? undefined : Number(env.SITE_LAT),
      longitude: env.SITE_LNG === undefined ? undefined : Number(env.SITE_LNG),
      radiusMetres: Number(env.SITE_RADIUS || 200),
    },
    historyFrom: env.HISTORY_FROM || '2026-10-25',
    historyTo: env.HISTORY_TO || yesterday,
    payrollMonths: (env.PAYROLL_MONTHS || '2026-09,2026-10,2026-11').split(',').filter(Boolean),
    only: env.ONLY ? env.ONLY.split(',') : SECTIONS,
  };
};

// ------------------------------------------------------------------------------------------------
// Signing in

/** POST to Identity on the work host, as a browser on that origin does. */
const identityPost = (config, io, path, body, cookie) =>
  io.fetch(`${config.identity}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: config.identityOrigin,
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
    redirect: 'manual',
  });

/**
 * A Work access token for one account. With `needMfa`, the session must have passed a second
 * factor: an account with none sets one up that only this run holds (second-factor.mjs), then signs
 * in again with it. `memory` keeps that key for the run.
 */
const signIn = async (config, io, account, memory, { needMfa = false } = {}) => {
  const login = () =>
    identityPost(config, io, '/api/auth/login', {
      identifier: account.identifier,
      password: account.password,
      organisation: config.organisation,
    });
  const enrolConfig = { ...config, mfaEnroll: needMfa };
  let response = await login();
  let challenged = false;
  let firstCode;
  if (response.status === 401) {
    challenged = true;
    firstCode = await response.clone().json().then((body) => body.code, () => undefined);
    response = (await answerChallenge(enrolConfig, io, response, memory)) ?? response;
  }
  let cookie = cookieValue(response, SESSION_COOKIE);
  if (response.status !== 200 || cookie === undefined) {
    let why = firstCode ?? '';
    try {
      why = (await response.clone().json()).code ?? why;
    } catch {
      // body already read
    }
    throw new Error(`Identity sign-in answered ${response.status} ${why}`.trim());
  }
  if (needMfa && !challenged) {
    // Two-step is optional for this account and not on yet: turn it on from the session, as the
    // Two-step page does, then sign in again with the code.
    const session = `${SESSION_COOKIE}=${cookie}`;
    const started = await identityPost(config, io, '/api/auth/mfa/enrollment', {}, session);
    if (started.status !== 200) throw new Error(`Identity two-step setup answered ${started.status}`);
    const offer = await started.json();
    io.secret(offer.secret);
    const parameters = totpParameters(offer.uri);
    const confirmed = await identityPost(
      config,
      io,
      '/api/auth/mfa/enrollment/confirm',
      { code: totp(offer.secret, Date.now(), parameters) },
      session,
    );
    if (confirmed.status !== 200) {
      throw new Error(`Identity two-step confirmation answered ${confirmed.status}`);
    }
    memory.secret = offer.secret;
    memory.parameters = parameters;
    memory.lastStep = Math.floor(Date.now() / 1000 / parameters.period);
    response = await login();
    if (response.status !== 401) throw new Error(`Identity sign-in after two-step answered ${response.status}`);
    response = (await answerChallenge(enrolConfig, io, response, memory)) ?? response;
    cookie = cookieValue(response, SESSION_COOKIE);
    if (response.status !== 200 || cookie === undefined) {
      throw new Error(`Identity two-step sign-in answered ${response.status}`);
    }
  }
  return decodeURIComponent(cookie);
};

/** A Work client for one account that signs in again when its token expires. */
const clientFor = async (config, io, account, options = {}) => {
  const memory = options.memory ?? {};
  const token = await signIn(config, io, account, memory, options);
  const client = createWorkClient({
    baseUrl: config.api,
    token,
    renew: () => signIn(config, io, account, memory, options),
    tenantId: config.tenantId,
    fetch: io.fetch,
    onWait: (seconds) => io.write(`rate limited; waiting ${seconds} s`),
  });
  const state = { token };
  client.memory = memory;
  /** A file upload (PDF), which the JSON client does not send. */
  client.upload = async (path, fileName, bytes) => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const headers = {
        accept: 'application/json',
        authorization: `Bearer ${state.token}`,
        'content-type': 'application/pdf',
        'x-file-name': encodeURIComponent(fileName),
      };
      if (config.tenantId) headers[TENANT_HEADER] = config.tenantId;
      const response = await io.fetch(`${config.api}${path}`, { method: 'POST', headers, body: bytes });
      if (response.status === 401 && attempt === 0) {
        state.token = await signIn(config, io, account, memory, options);
        continue;
      }
      const text = await response.text();
      if (!response.ok) throw new ApiError('POST', path, response.status, sanitize(text).slice(0, 200));
      return JSON.parse(text);
    }
    throw new Error(`upload to ${path} was refused twice`);
  };
  return client;
};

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

  // --- Leave: the employee asks in the app; her manager decides; HR decides the manager's own.
  const upload = async (client, name, lines) => (await client.upload(`${V1}/me/leave/documents`, name, simplePdf(lines))).attachmentId;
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
