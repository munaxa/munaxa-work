#!/usr/bin/env node
/**
 * Loads a Testing dataset into one Work tenant through the Work API (MW-004): the synthetic one
 * (default) or, with `--dataset demo`, the demo starter company (demo-dataset.mjs).
 * See tooling/testing-data/README.md. Node built-ins only.
 *
 *   node tooling/testing-data/load-synthetic.mjs [--dataset synthetic|demo] [--dry-run]
 *     [--employees 30] [--period 2026-12]
 *     [--target-confirm=<host>] [--skip-attendance-policy] [--admit-member <sub>]...
 *     [--dry-run-first] [--mfa-enroll]
 *
 * Idempotent: every record is looked up by a deterministic key before it is created, so a second
 * run against the same tenant creates nothing. `--dry-run` makes only GET requests and prints what
 * a real run would create. Prints codes and counts; never a token, a password or a person's name.
 *
 * `--admit-member <sub>` (repeatable) admits an existing Identity account first (admit-members.mjs).
 *
 * `--dry-run-first` signs in once, runs the dry run, and loads for real only if it succeeded.
 * `--mfa-enroll` lets the loader set up a second factor that only this run holds when Identity asks
 * for one (second-factor.mjs); LOADER_TOTP_SECRET or LOADER_TOTP_SECRET_FILE answers an existing one.
 *
 * Only localhost or a host under `.test.munaxa.com` is a target without `--target-confirm`;
 * production is refused outright (target-guard.mjs).
 *
 * Exit code: 0 on success, 1 when a request failed, 2 when the inputs are incomplete or the target
 * is refused.
 */

import { readFileSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { DEMO_DATASET } from './demo-dataset.mjs';
import { peopleSteps } from './employee-steps.mjs';
import { calendarSteps } from './calendar-steps.mjs';
import {
  attendanceSteps,
  compensationSteps,
  leaveSteps,
  organizationSteps,
  payrollSteps,
} from './load-steps.mjs';
import { SYNTHETIC_DATASET } from './synthetic-dataset.mjs';
import { ConfigurationError, accessToken, passwordOf } from './credentials.mjs';
import { TargetRefusedError, guardTargets } from './target-guard.mjs';
import { ApiError, RENEWALS, createWorkClient, sanitize } from './work-client.mjs';
import { admitMembers, memberSub } from './admit-members.mjs';

export { ConfigurationError, accessToken, passwordOf };

/** `--dataset synthetic` (the default) or `--dataset demo` (demo-dataset.mjs). */
export const DATASETS = { synthetic: SYNTHETIC_DATASET, demo: DEMO_DATASET };

export const parseArguments = (argv) => {
  const options = {
    dryRun: false,
    dryRunFirst: false,
    mfaEnroll: false,
    dataset: 'synthetic',
    employees: undefined,
    period: undefined,
    targetConfirm: undefined,
    skipAttendancePolicy: false,
    admitMembers: [],
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--dry-run') options.dryRun = true;
    else if (argument === '--dry-run-first') options.dryRunFirst = true;
    else if (argument === '--mfa-enroll') options.mfaEnroll = true;
    else if (argument === '--skip-attendance-policy') options.skipAttendancePolicy = true;
    else if (argument.startsWith('--target-confirm=')) {
      options.targetConfirm = argument.slice('--target-confirm='.length);
      if (options.targetConfirm === '')
        throw new ConfigurationError('--target-confirm needs a host.');
    } else if (argument === '--employees') options.employees = Number(argv[(index += 1)]);
    else if (argument === '--period') options.period = argv[(index += 1)];
    else if (argument === '--dataset') options.dataset = argv[(index += 1)];
    else if (argument === '--admit-member') {
      const sub = memberSub(argv[(index += 1)]);
      if (!options.admitMembers.includes(sub)) options.admitMembers.push(sub);
    } else throw new ConfigurationError(`Unknown argument ${argument}.`);
  }
  if (options.dryRun && options.dryRunFirst) {
    throw new ConfigurationError('Give --dry-run or --dry-run-first, not both.');
  }
  const dataset = DATASETS[options.dataset];
  if (dataset === undefined) {
    throw new ConfigurationError(
      `Unknown dataset ${options.dataset}; use ${Object.keys(DATASETS).join(' or ')}.`,
    );
  }
  options.employees ??= dataset.defaultEmployees;
  options.period ??= dataset.defaultPeriod;
  dataset.roster(options.employees);
  dataset.payrollPeriod(options.period);
  return options;
};

export const loadConfig = (env, argv) => {
  const options = parseArguments(argv);
  const missing = [];
  if (!env.WORK_BASE_URL) missing.push('WORK_BASE_URL');
  const hasLogin = env.LOADER_IDENTIFIER && (env.LOADER_PASSWORD || env.LOADER_PASSWORD_FILE);
  if (!env.LOADER_TOKEN_FILE && !hasLogin) {
    missing.push(
      'LOADER_TOKEN_FILE, or LOADER_IDENTIFIER and LOADER_PASSWORD or LOADER_PASSWORD_FILE',
    );
  }
  if (missing.length > 0) throw new ConfigurationError(`Missing inputs: ${missing.join('; ')}.`);
  const work = env.WORK_BASE_URL.replace(/\/+$/, '');
  const identity = (env.IDENTITY_BASE_URL || work).replace(/\/+$/, '');
  const api = (env.WORK_API_BASE_URL || work).replace(/\/+$/, '');
  // Every host that receives the credential or a write is checked, not only WORK_BASE_URL.
  guardTargets([work, api, identity], options.targetConfirm);
  // Setting up a factor signs the account out everywhere and leaves a factor nobody holds: only
  // for a synthetic loader account under .test (RFC 2606), never a person's (review M-1).
  if (options.mfaEnroll && !/^[^@\s]+@([a-z0-9-]+\.)*test$/i.test(env.LOADER_IDENTIFIER ?? '')) {
    throw new ConfigurationError(
      '--mfa-enroll is only for a synthetic loader account whose address ends in .test (such as ' +
        'loader@example.test); it would sign a real person out everywhere.',
    );
  }
  return {
    ...options,
    api,
    identity,
    identityOrigin: env.IDENTITY_ORIGIN || new URL(identity).origin,
    organisation: env.IDENTITY_ORGANISATION || undefined,
    tenantId: env.WORK_TENANT_ID || undefined,
    tokenFile: env.LOADER_TOKEN_FILE || undefined,
    identifier: env.LOADER_IDENTIFIER || undefined,
    password: env.LOADER_PASSWORD || undefined,
    passwordFile: env.LOADER_PASSWORD_FILE || undefined,
    allowSharedPasswordFile: env.LOADER_ALLOW_SHARED_PASSWORD_FILE === '1',
    totpSecret: env.LOADER_TOTP_SECRET || undefined,
    totpSecretFile: env.LOADER_TOTP_SECRET_FILE || undefined,
  };
};

/** A stand-in for a record a dry run would create: every `…Id` reads as "planned". */
const plannedRecord = () =>
  new Proxy(
    { status: 'draft', planned: true },
    {
      get: (target, key) =>
        key in target
          ? target[key]
          : typeof key === 'string' && /id$/i.test(key)
            ? 'planned'
            : undefined,
    },
  );

/**
 * Organization views name their key `id`; a create acknowledgement names it `<thing>Id`. A record
 * known only from its acknowledgement is given `id` too, so a step can use either.
 */
const withId = (record) => {
  if (record.id !== undefined || typeof record !== 'object') return record;
  const key = Object.keys(record).find((name) => /Id$/.test(name));
  return key === undefined ? record : { ...record, id: record[key] };
};

/**
 * Runs the load. `io`: fetch, write (one line), readFile. Returns the counts; throws on the first
 * request that fails, after printing what was done up to then. With `--dry-run-first`, one sign-in
 * serves a dry run and then, only if that succeeded, the real load (whose counts are returned).
 */
export const runLoader = async (config, io) => {
  const memory = {};
  const token = await accessToken(config, io, memory);
  // An access token lives 15 minutes. When Work answers 401, sign in again (never with a token
  // file, which cannot be renewed), at most a few times a run.
  let renewals = 0;
  const renew = config.tokenFile
    ? undefined
    : async () => {
        // At most RENEWALS a run, however many passes (--dry-run-first) share the sign-in.
        renewals += 1;
        if (renewals > RENEWALS) throw new Error(`Work answered 401 after ${RENEWALS} sign-ins`);
        io.write('access token expired; signing in again');
        session.token = await accessToken(config, io, memory);
        return session.token;
      };
  const session = { token, renew };
  if (!config.dryRunFirst) return loadOnce(config, io, session);
  await loadOnce({ ...config, dryRun: true }, io, session);
  return loadOnce({ ...config, dryRun: false }, io, session);
};

const loadOnce = async (config, io, session) => {
  const client = createWorkClient({
    baseUrl: config.api,
    token: session.token,
    renew: session.renew,
    tenantId: config.tenantId,
    fetch: io.fetch,
    ...(io.sleep ? { sleep: io.sleep } : {}),
    onWait: (seconds) => io.write(`rate limited; waiting ${seconds} s as the API asked`),
  });
  const writes = [];
  // A dry run's client cannot write: the guard is here, not in each step.
  const api = config.dryRun
    ? {
        ...client,
        post: async (path) => {
          writes.push(path);
          throw new Error(`dry run attempted a write to ${path}`);
        },
        put: async (path) => {
          writes.push(path);
          throw new Error(`dry run attempted a write to ${path}`);
        },
      }
    : client;
  const counts = { created: 0, existing: 0, planned: 0, unverifiable: 0 };
  const verb = config.dryRun ? 'would create' : 'created';

  /**
   * `conflictMeansExists`: a 409 on create counts as already present. With `conflictDetail`, only a
   * 409 whose detail is exactly that reason does; any other 409 fails the run.
   */
  const ensure = async (
    label,
    { find, create, conflictMeansExists = false, conflictDetail = undefined },
  ) => {
    const found = await find();
    if (found !== undefined) {
      counts.existing += 1;
      return { record: found, created: false };
    }
    if (config.dryRun && conflictMeansExists) {
      // Nothing lists these, so a dry run cannot tell; a real run is refused (409) if present.
      counts.unverifiable += 1;
      return { record: {}, created: false };
    }
    if (config.dryRun) {
      counts.planned += 1;
      io.write(`${verb} ${label}`);
      return { record: plannedRecord(), created: true, planned: true };
    }
    try {
      const answer = await create();
      counts.created += 1;
      io.write(`${verb} ${label}`);
      // A create answers with an acknowledgement ({ unitTypeId, code }) rather than the view, so
      // the record is read back the way a later run would find it.
      return { record: withId((await find()) ?? answer ?? {}), created: true };
    } catch (error) {
      const present =
        conflictMeansExists &&
        error instanceof ApiError &&
        error.status === 409 &&
        (conflictDetail === undefined || error.detail === conflictDetail);
      if (present) {
        counts.existing += 1;
        return { record: {}, created: false };
      }
      throw error;
    }
  };
  const dataset = DATASETS[config.dataset];
  const context = {
    api,
    ensure,
    dataset,
    isPlanned: (entry) => entry?.planned === true,
    options: { skipAttendancePolicy: config.skipAttendancePolicy },
  };

  // Both datasets assign a pay plan tenant-wide, and Compensation refuses a salary when two plans
  // apply (plan_assignment_ambiguous). One dataset per tenant, then: refuse before any write.
  const otherPlans = Object.values(DATASETS)
    .filter((other) => other !== dataset)
    .map((other) => other.plan.code);
  const foreign = (await api.list(`/api/v1/compensation/plans`)).find((plan) =>
    otherPlans.includes(plan.code),
  );
  if (foreign !== undefined) {
    throw new ConfigurationError(
      `This tenant already holds pay plan ${foreign.code} from another dataset; load one dataset ` +
        'per tenant (two tenant-wide pay plans make every salary ambiguous).',
    );
  }

  await admitMembers(api, config.admitMembers, {
    dryRun: config.dryRun,
    counts,
    write: io.write,
  });

  const organization = await organizationSteps(context);
  await calendarSteps(context);
  const { leaveTypes } = await leaveSteps(context);
  const { schedule } = await attendanceSteps(context);
  const { components } = await compensationSteps(context);
  await payrollSteps(context, {
    legalEntity: organization.legalEntity,
    period: dataset.payrollPeriod(config.period),
  });
  await peopleSteps(
    context,
    { ...organization, leaveTypes, schedule, components },
    dataset.roster(config.employees),
  );

  io.write(
    config.dryRun
      ? `Dry run: ${counts.planned} to create, ${counts.existing} already present, ` +
          `${counts.unverifiable} not checkable without writing (created or refused as present), no writes.`
      : `Done: ${counts.created} created, ${counts.existing} already present.`,
  );
  return { ...counts, writes };
};

export const main = async (env = process.env, argv = process.argv.slice(2)) => {
  let config;
  try {
    config = loadConfig(env, argv);
  } catch (error) {
    const refused =
      error instanceof ConfigurationError ||
      error instanceof RangeError ||
      error instanceof TargetRefusedError;
    if (!refused) throw error;
    process.stderr.write(`load-synthetic: ${error.message} See tooling/testing-data/README.md.\n`);
    return 2;
  }
  const secrets = [config.password, config.totpSecret].filter(Boolean);
  const clean = (text) =>
    secrets.reduce((out, secret) => out.split(secret).join('[redacted]'), sanitize(text));
  try {
    await runLoader(config, {
      fetch: globalThis.fetch,
      write: (line) => process.stdout.write(`${clean(line)}\n`),
      readFile: (path) => readFileSync(path, 'utf8'),
      fileMode: (path) => statSync(path).mode,
      secret: (value) => secrets.push(value),
    });
    return 0;
  } catch (error) {
    if (error instanceof ConfigurationError) {
      process.stderr.write(`load-synthetic: ${clean(error.message)}\n`);
      return 2;
    }
    process.stderr.write(
      `load-synthetic: ${clean(error instanceof Error ? error.message : error)}\n`,
    );
    return 1;
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then((code) => {
    process.exitCode = code;
  });
}
