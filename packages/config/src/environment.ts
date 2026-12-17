import { z } from 'zod';

import { readLicensing } from './licensing.js';
import {
  readPlatformAuthentication,
  type PlatformAuthenticationConfiguration,
} from './platform-authentication.js';
import { tokenGrantIssues } from './grant-source.js';
import { pushIssues } from './push-source.js';

/**
 * Environment variables are strings, and `z.coerce.boolean()` is the wrong tool for them: it
 * applies JavaScript truthiness, so the string "false" becomes `true` and a variable set to
 * disable something switches it on. This accepts the spellings people actually write and
 * rejects everything else rather than guessing.
 */
const booleanFromEnvironment = (defaultValue: boolean) =>
  z
    .enum(['true', 'false', '1', '0', 'yes', 'no', 'on', 'off'])
    .transform((value) => ['true', '1', 'yes', 'on'].includes(value))
    .or(z.boolean())
    .default(defaultValue);

/**
 * The environment schema. This is the only place in Munaxa Work that reads `process.env`
 * (ADR-0018, and enforced by the lint layer). Every other package receives typed configuration
 * by injection, which is also what keeps the application deployment agnostic.
 *
 * A missing or invalid variable fails startup. There is no default that silently masks a
 * misconfigured environment, and no environment-specific branch anywhere in business code.
 */
export const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().min(1).default('munaxa-work'),
  APP_VERSION: z.string().min(1).default('0.0.0'),
  BUILD_SHA: z.string().default('unknown'),

  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  API_PREFIX: z.string().min(1).default('api'),

  DATABASE_URL: z.string().url(),
  DATABASE_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),

  REDIS_URL: z.string().url().optional(),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  LOG_PRETTY: booleanFromEnvironment(false),

  DEFAULT_LOCALE: z.string().min(2).default('en'),
  DEFAULT_CALENDAR: z.enum(['gregorian', 'hijri']).default('gregorian'),
  DEFAULT_TIME_ZONE: z.string().min(1).default('UTC'),
  DEFAULT_NUMERALS: z.enum(['western', 'arabic-indic']).default('western'),

  /**
   * Workforce Identity defaults. They are configuration rather than constants because a tenant
   * with a slow onboarding process and one that expects same-day acceptance are both ordinary,
   * and hardcoding either would make the other wrong.
   *
   * As of Phase 3 these are the *fallback* rather than the answer: a tenant that has configured
   * itself resolves its own settings from `tenant_settings`, and these apply only to a tenant
   * that has not (ADR-0036). Keeping them means a tenant created five minutes ago still works.
   */
  INVITATION_VALIDITY_DAYS: z.coerce.number().int().min(1).max(365).default(14),
  DEFAULT_PORTALS: z
    .string()
    .default('employee')
    .transform((value) =>
      value
        .split(',')
        .map((portal) => portal.trim())
        .filter((portal) => portal !== ''),
    )
    .pipe(z.array(z.enum(['employee', 'manager', 'admin'])).min(1)),

  /**
   * The key People's duplicate detection derives its match digests with (Phase 4).
   *
   * A national identifier is compared through a keyed digest rather than in plaintext, so the
   * query that answers "who else holds this number" never reads anybody's number, and the index
   * that makes it fast holds nothing worth stealing. An unkeyed hash would not do: national
   * identifier spaces are small enough to enumerate, so a plain SHA-256 of one is recoverable by
   * anybody who obtains the column.
   *
   * The development default exists so a checkout runs; `refineEnvironment` below refuses it in
   * production, because a shipped default key is the same key in every deployment.
   */
  PII_MATCH_SECRET: z.string().min(32).default('development-only-people-match-secret-change-me'),

  OPENAPI_ENABLED: booleanFromEnvironment(true),

  /**
   * What this deployment needs in order to verify a token Platform issued (ADR-0001).
   *
   * Held as raw strings here because no single one of them is valid or invalid on its own —
   * an issuer without keys is not a worse issuer, it is an unusable configuration — and a
   * rule that spans variables belongs in `refineEnvironment`, which is where it is. The
   * structured contract they describe is `readPlatformAuthentication`.
   *
   * Supplying none of the four is a supported deployment: the API then runs with
   * `UnauthenticatedPort` and answers 401 to every business route, exactly as today.
   */
  PLATFORM_AUTH_ISSUER: z.string().optional(),
  PLATFORM_AUTH_AUDIENCE: z.string().optional(),
  PLATFORM_AUTH_ALGORITHM: z.string().optional(),
  PLATFORM_AUTH_PUBLIC_KEYS: z.string().optional(),
  /** Tolerance for drift between Platform's clock and this one. Platform's own default. */
  PLATFORM_AUTH_CLOCK_SKEW_MS: z.coerce.number().int().min(0).max(300_000).default(30_000),
  /**
   * Whether every access token is also checked against Identity's live session state (WK-02,
   * ADR-0080). `introspect` is the default and the only value production accepts; `disabled` is
   * for a local machine with no Identity running, and is refused when `NODE_ENV=production`.
   */
  PLATFORM_AUTH_REVOCATION_CHECK: z.enum(['introspect', 'disabled']).default('introspect'),
  /** Identity's introspection route. Derived from `PLATFORM_AUTH_ISSUER` when unset. */
  PLATFORM_AUTH_INTROSPECTION_URL: z.string().optional(),
  /**
   * How long one "still active" answer is reused, at most. This is the whole of the revocation
   * window, and it is bounded at 30 s so that nobody can configure the check away.
   */
  PLATFORM_AUTH_REVOCATION_CACHE_MS: z.coerce.number().int().min(0).max(30_000).default(5_000),
  /** How long to wait for Identity before refusing the request. */
  PLATFORM_AUTH_INTROSPECTION_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(10_000)
    .default(2_000),
  /**
   * Where a principal's Work grants come from (MW-012, ADR-0081). Identity answers them on the
   * session check (`GET /api/auth/introspect?grants=munaxa-work`) and no longer puts them in the
   * token. `refuse` (default): an answer without grants confers nothing. `accept`: for the rollout
   * only, an answer without grants (an Identity that predates ADR-0009 there) falls back to the
   * token's `perms`; turn it off once Identity is upgraded. Grants that Identity *did* answer are
   * always used and the token's are then ignored.
   */
  PLATFORM_AUTH_TOKEN_GRANTS: z.enum(['refuse', 'accept']).default('refuse'),
  /**
   * The last day `accept` may run in production (`YYYY-MM-DD`, UTC). Required with `accept` when
   * `NODE_ENV=production`, and refused once it has passed, so the rollout fallback cannot be left on
   * by being forgotten (security review M-6, L-3).
   */
  PLATFORM_AUTH_TOKEN_GRANTS_UNTIL: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'a date, YYYY-MM-DD')
    .optional(),
  /**
   * Identity's credential for Work, sent with every call Work makes to Identity's organisation role
   * API so Identity can tell Work's backend from any other holder of a user's token (security
   * review M-4; Identity's `IDENTITY_PRODUCT_CREDENTIAL_WORK`). A secret: from the deployment's
   * secret store, never a file in the repository.
   */
  IDENTITY_PRODUCT_CREDENTIAL: z.string().min(32).optional(),
  /**
   * Whether sensitive permissions (people identifiers, compensation, payroll, documents, member and
   * role administration) need a session that passed a second factor (H-5, ADR-0081). Two-step is
   * the person's own choice (owner decision, 1 Dec 2026; ADR-0081 amendment, Identity ADR-0014), so
   * `off` is the default: who must use a second factor is Identity's `MFA_POLICY`, which asks at
   * sign-in. `required` puts the H-5 rule back for a deployment that wants it.
   */
  WORK_SENSITIVE_PERMISSIONS_MFA: z.enum(['required', 'off']).default('off'),
  /**
   * Sign-ins "Remove from company" always refuses, whatever roles they hold at the moment: a
   * comma-separated list of addresses or Identity account ids (owner rule, 16 Dec 2026: the owner's
   * own account must never be removable, even after another administrator took its roles away).
   */
  WORK_PROTECTED_ACCOUNTS: z.string().max(2000).default('admin.tamer@munaxa.com'),

  /**
   * Where entitlements come from — `NONE` (default, nothing gated, as before; refused in
   * production, including when unset), `LICENSE_FILE` (a
   * signed Munaxa licence verified offline; on premises) or `CONTROL_PLANE` (the central Munaxa
   * subscription service, asked per tenant; Munaxa-hosted). The rules that span these are in
   * `readLicensing`, for the same reason the Platform authentication ones are in their reader.
   */
  LICENSING_MODE: z.enum(['NONE', 'LICENSE_FILE', 'CONTROL_PLANE']).default('NONE'),
  /** The central service's origin, e.g. `https://control.munaxa.com`. */
  CONTROL_PLANE_URL: z.string().url().optional(),
  /** This deployment's service credential (`mxc_…`), issued in the Super Admin portal. A secret. */
  CONTROL_PLANE_TOKEN: z.string().min(20).optional(),
  LICENSE_FILE_PATH: z.string().min(1).optional(),
  /** JSON `[{"kid":"…","publicKey":"-----BEGIN PUBLIC KEY-----…"}]`. Public keys only. */
  LICENSE_PUBLIC_KEYS: z.string().min(1).optional(),
  LICENSE_ALGORITHM: z.enum(['ES256', 'RS256']).default('ES256'),
  LICENSE_INSTALLATION_ID: z.string().min(1).max(128).optional(),
  /** The signed revocation list Munaxa delivers with the licence (`mxr1`). Optional. */
  LICENSE_REVOCATION_PATH: z.string().min(1).optional(),

  /**
   * Munaxa Control's "New customer" for Work in the cloud (17 Dec 2026): `enabled` makes this
   * deployment collect new companies from Control, ask Identity for each one's organisation and
   * first administrator, and make the Work company bound to it (`apps/api/src/cloud-setup`). Needs
   * `LICENSING_MODE=CONTROL_PLANE`, `PLATFORM_AUTH_ISSUER` and Work's Identity client below.
   */
  WORK_CLOUD_SETUP: z.enum(['enabled', 'disabled']).default('disabled'),
  /**
   * Work's own Identity client for it: a `work-` client serving organisation `*`, listed in
   * Identity's `IDENTITY_OIDC_ORGANISATION_CLIENTS`. The secret is a secret: from the deployment's
   * secret store, never a file in the repository.
   */
  WORK_CLOUD_SETUP_CLIENT_ID: z
    .string()
    .regex(/^work-[a-z0-9-]{1,60}$/, 'a work- client id')
    .optional(),
  WORK_CLOUD_SETUP_CLIENT_SECRET: z.string().min(32).optional(),

  /**
   * How many reverse proxies stand in front of the API (M-5). `1` behind one load balancer, `0`
   * when clients connect directly. Express then takes the client address from that many
   * `X-Forwarded-For` hops and no further, so a client cannot choose its own address by sending
   * the header itself. The same variable, with the same meaning, as Identity's.
   */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),

  /**
   * API rate limits (M-5). Two buckets, both per process and per minute:
   *
   * - `RATE_LIMIT_USER_PER_MINUTE` for every authenticated person, keyed on their Platform
   *   account, so one person (or one stolen session) cannot exhaust the API for a whole company;
   * - `RATE_LIMIT_ANONYMOUS_IP_PER_MINUTE` for requests that carry no credential at all, keyed on
   *   the client address, which is the cheap flood that never reaches a person.
   *
   * Requests that carry a credential are not limited by address: the Work admin calls this API
   * from its own server on behalf of every signed-in person, so one address can be everybody.
   * `RATE_LIMIT_ENABLED=false` is for a load test on a developer machine and is refused in
   * production.
   */
  RATE_LIMIT_ENABLED: booleanFromEnvironment(true),
  RATE_LIMIT_USER_PER_MINUTE: z.coerce.number().int().min(10).max(100_000).default(1_000),
  RATE_LIMIT_ANONYMOUS_IP_PER_MINUTE: z.coerce.number().int().min(10).max(100_000).default(300),

  /**
   * Where the people Work notifies can open Work, for the link in an email. Optional: without it
   * the message says what happened and names no link. Must be https in production.
   */
  WORK_PUBLIC_URL: z.string().url().optional(),

  /**
   * How notifications leave the process (H-6).
   *
   * - `none` (default): recorded and not delivered, exactly as before this variable existed.
   * - `log`: written to the application log, body included, so a developer can read them. Refused
   *   in production, where it would write people's mail into the logs.
   * - `ses`: sent as email through Amazon SES (API v2) with the task's own IAM role. Needs
   *   `NOTIFICATIONS_EMAIL_FROM`, an address or domain verified in SES.
   */
  NOTIFICATIONS_EMAIL_TRANSPORT: z.enum(['none', 'log', 'ses']).default('none'),
  /** `Munaxa Work <no-reply@munaxa.com>` or a bare address. */
  NOTIFICATIONS_EMAIL_FROM: z.string().min(3).max(320).optional(),
  /** Defaults to the SDK's own region resolution (`AWS_REGION` on ECS). */
  NOTIFICATIONS_SES_REGION: z.string().min(1).optional(),
  /** An SES configuration set, for bounce and complaint events. Optional. */
  NOTIFICATIONS_SES_CONFIGURATION_SET: z.string().min(1).optional(),

  /** Push to the Munaxa Work app (ADR-0089): `none` (default), `log` (not production), `fcm`. */
  NOTIFICATIONS_PUSH_TRANSPORT: z.enum(['none', 'log', 'fcm']).default('none'),
  FCM_SERVICE_ACCOUNT_JSON: z.string().min(2).max(20_000).optional(),

  /**
   * Where document files live (H-6).
   *
   * - `none` (default): no storage. Downloads answer "unavailable" and no upload slot is issued,
   *   exactly as before this variable existed.
   * - `s3`: Amazon S3 with the task's own IAM role. Needs `DOCUMENTS_S3_BUCKET`. Every object key
   *   starts with the tenant's identifier, and a key outside the caller's tenant is never signed.
   */
  DOCUMENTS_STORAGE: z.enum(['none', 's3']).default('none'),
  DOCUMENTS_S3_BUCKET: z
    .string()
    .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, 'must be an S3 bucket name')
    .optional(),
  DOCUMENTS_S3_REGION: z.string().min(1).optional(),
  /** A KMS key for SSE-KMS on uploads. Unset, the bucket's default encryption applies. */
  DOCUMENTS_S3_KMS_KEY_ID: z.string().min(1).optional(),
  /** The largest file an upload slot accepts. 25 MiB by default. */
  DOCUMENTS_MAX_UPLOAD_BYTES: z.coerce
    .number()
    .int()
    .min(1_024)
    .max(5 * 1_024 * 1_024 * 1_024)
    .default(25 * 1_024 * 1_024),
});

const DEVELOPMENT_MATCH_SECRET = 'development-only-people-match-secret-change-me';

export type Environment = z.infer<typeof environmentSchema>;

/** Thrown when the environment is invalid. Startup stops here rather than failing later. */
export class ConfigurationError extends Error {
  public constructor(issues: readonly string[]) {
    super(`Invalid environment configuration:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'ConfigurationError';
  }
}

/**
 * Validates a raw environment. Pass `process.env` at the composition root; pass an explicit
 * object in tests. Returns a frozen, typed value.
 */
export const loadEnvironment = (source: Record<string, string | undefined>): Environment => {
  const result = environmentSchema.safeParse(source);

  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    throw new ConfigurationError(issues);
  }

  const issues = refineEnvironment(result.data);

  if (issues.length > 0) throw new ConfigurationError(issues);

  return Object.freeze(result.data);
};

/**
 * The rules a single variable's schema cannot express, because they depend on another variable.
 *
 * Checked here rather than at the point of use, so a deployment that would be insecure fails at
 * startup instead of behaving correctly until the day somebody looks.
 */
const refineEnvironment = (environment: Environment): readonly string[] => [
  ...matchSecretIssues(environment),
  ...platformAuthenticationIssues(environment),
  ...licensingIssues(environment),
  ...hardeningIssues(environment),
  ...integrationIssues(environment),
  ...pushIssues(environment),
  ...tokenGrantIssues(environment),
  ...cloudSetupIssues(environment),
];

/** Cloud setup is either fully configured or off; never half of it. */
const cloudSetupIssues = (environment: Environment): readonly string[] => {
  if (environment.WORK_CLOUD_SETUP !== 'enabled') return [];
  const issues: string[] = [];
  if (environment.LICENSING_MODE !== 'CONTROL_PLANE') {
    issues.push('WORK_CLOUD_SETUP: enabled needs LICENSING_MODE=CONTROL_PLANE.');
  }
  if (!environment.PLATFORM_AUTH_ISSUER) {
    issues.push('WORK_CLOUD_SETUP: enabled needs PLATFORM_AUTH_ISSUER (Identity).');
  }
  if (!environment.WORK_CLOUD_SETUP_CLIENT_ID || !environment.WORK_CLOUD_SETUP_CLIENT_SECRET) {
    issues.push(
      'WORK_CLOUD_SETUP: enabled needs WORK_CLOUD_SETUP_CLIENT_ID and WORK_CLOUD_SETUP_CLIENT_SECRET.',
    );
  }
  return issues;
};

/** M-5: the switches that exist for a developer machine and must never reach production. */
const hardeningIssues = (environment: Environment): readonly string[] =>
  environment.NODE_ENV === 'production' && !environment.RATE_LIMIT_ENABLED
    ? ['RATE_LIMIT_ENABLED: rate limiting must stay on in production.']
    : [];

/** H-6: an integration is either fully configured or not selected; never half of one. */
const integrationIssues = (environment: Environment): readonly string[] => {
  const issues: string[] = [];
  const production = environment.NODE_ENV === 'production';

  if (
    environment.NOTIFICATIONS_EMAIL_TRANSPORT === 'ses' &&
    !environment.NOTIFICATIONS_EMAIL_FROM
  ) {
    issues.push('NOTIFICATIONS_EMAIL_FROM: required when NOTIFICATIONS_EMAIL_TRANSPORT=ses.');
  }
  if (production && environment.NOTIFICATIONS_EMAIL_TRANSPORT === 'log') {
    issues.push(
      'NOTIFICATIONS_EMAIL_TRANSPORT: log is refused in production, because it writes the content of every notification into the application log.',
    );
  }
  if (
    production &&
    environment.WORK_PUBLIC_URL !== undefined &&
    !environment.WORK_PUBLIC_URL.startsWith('https://')
  ) {
    issues.push('WORK_PUBLIC_URL: must be https in production.');
  }
  if (environment.DOCUMENTS_STORAGE === 's3' && !environment.DOCUMENTS_S3_BUCKET) {
    issues.push('DOCUMENTS_S3_BUCKET: required when DOCUMENTS_STORAGE=s3.');
  }
  return issues;
};

const licensingIssues = (environment: Environment): readonly string[] => {
  const licensing = readLicensing(environment);

  return licensing.kind === 'invalid' ? licensing.issues : [];
};

const matchSecretIssues = (environment: Environment): readonly string[] =>
  environment.NODE_ENV === 'production' && environment.PII_MATCH_SECRET === DEVELOPMENT_MATCH_SECRET
    ? [
        'PII_MATCH_SECRET: the development default must not be used in production. It is the key People derives duplicate-match digests with, and a shipped default is the same key in every deployment.',
      ]
    : [];

/**
 * Refuses a half-configured or unusable Platform authentication contract.
 *
 * Startup is the only honest place for this. The alternative — discovering at the first request
 * that the keys were malformed — means the deployment looks healthy, passes its readiness probe
 * and answers 401 to everybody, which reads exactly like "Platform is down" and is not.
 */
const platformAuthenticationIssues = (environment: Environment): readonly string[] => {
  const platform = readPlatformAuthentication(environment);

  return platform.kind === 'invalid' ? platform.issues : [];
};

/**
 * The Platform authentication contract, or `undefined` when this deployment configured none.
 *
 * `undefined` is not a failure and not a fallback: it is the deployment that has not been given
 * Platform's issuer yet, and it selects the port that authenticates nobody. An *invalid*
 * contract never reaches here, because `loadEnvironment` already refused to start.
 */
export const platformAuthenticationFrom = (
  environment: Environment,
): PlatformAuthenticationConfiguration | undefined => {
  const platform = readPlatformAuthentication(environment);

  return platform.kind === 'configured' ? platform.configuration : undefined;
};

/**
 * Reads and validates the real process environment. This is the only expression in Munaxa Work
 * that touches `process.env`; every composition root calls this instead, so the lint rule that
 * forbids environment access stays absolute rather than carrying an exception.
 */
export const loadProcessEnvironment = (): Environment => loadEnvironment(process.env);
