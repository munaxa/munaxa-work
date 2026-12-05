/**
 * Shared pieces of load-mobile-test.mjs: the two people, dates and times, a small PDF, and the
 * sign-in that the loader, the approver and the two people use.
 */
import { DEMO_DATASET } from './demo-dataset.mjs';
import { guardTargets } from './target-guard.mjs';
import { answerChallenge, cookieValue, totp, totpParameters } from './second-factor.mjs';
import { ApiError, TENANT_HEADER, createWorkClient, sanitize } from './work-client.mjs';

export const V1 = '/api/v1';
export const SESSION_COOKIE = '__Host-mx_session';
export const ZONE_OFFSET_HOURS = 3; // Asia/Amman, UTC+3 all year since 2022.
export const NATIVE_CLIENT = 'work-mobile';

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

export const SECTIONS = ['people', 'logins', 'leave-types', 'site', 'attendance', 'leave', 'claims', 'letters', 'payroll', 'check'];

// ------------------------------------------------------------------------------------------------
// Small helpers

export const pad = (value, size = 2) => String(value).padStart(size, '0');
export const versionOf = (record) => (typeof record?.version === 'number' ? record.version : 1);
export const idOf = (record, ...names) => names.map((name) => record?.[name]).find((v) => v !== undefined);

/** Every civil date from `from` to `to`, inclusive. */
export const datesBetween = (from, to) => {
  const out = [];
  for (let at = new Date(`${from}T00:00:00Z`); at <= new Date(`${to}T00:00:00Z`); ) {
    out.push(at.toISOString().slice(0, 10));
    at = new Date(at.getTime() + 86_400_000);
  }
  return out;
};
export const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 Sunday .. 6 Saturday
export const isWorkingDay = (date) => [0, 1, 2, 3, 4].includes(weekday(date));
export const holidays = new Set(DEMO_DATASET.calendar?.holidays?.map((one) => one.onDate) ?? []);

/** A local Amman wall-clock time on a date, as an ISO instant. */
export const ammanInstant = (date, minutes) => {
  const utcMinutes = minutes - ZONE_OFFSET_HOURS * 60;
  const at = new Date(`${date}T00:00:00Z`).getTime() + utcMinutes * 60_000;
  return new Date(at).toISOString();
};

/** A stable pseudo-random number in [0, 1) for a key, so a re-run produces the same times. */
export const noise = (key) => {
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
export const identityPost = (config, io, path, body, cookie) =>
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
export const signIn = async (config, io, account, memory, { needMfa = false } = {}) => {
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
export const clientFor = async (config, io, account, options = {}) => {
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

/** Uploads a PDF leave or claim document as the person and returns its attachment id. */
export const upload = async (client, name, lines) =>
  (await client.upload(`${V1}/me/leave/documents`, name, simplePdf(lines))).attachmentId;
