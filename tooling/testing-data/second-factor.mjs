/**
 * The loader's second factor (TOTP, RFC 6238), so it can sign in to an account Identity's MFA policy
 * covers, the way a person does with an authenticator app. Work refuses its sensitive permissions
 * (pay, payroll, contracts, documents) to a session without a second factor, and the Testing org
 * admin persona the loader uses is on Identity's MFA_PRIVILEGED_ROLES list, so a password alone gets
 * only a challenge. Node built-ins only.
 *
 * Two ways through the challenge, both over Identity's public routes and nothing else:
 *
 * - `AUTH_MFA_REQUIRED` (the account has a factor): a code computed from LOADER_TOTP_SECRET or
 *   LOADER_TOTP_SECRET_FILE goes to `POST /api/auth/mfa/verify`.
 * - `AUTH_MFA_ENROLLMENT_REQUIRED` (it has none yet), and only with `--mfa-enroll`: the loader sets
 *   one up exactly as the sign-in page does (`POST /api/auth/mfa/enrollment`, then `/confirm` with
 *   a code), and Identity signs it in. The key Identity hands back lives in this process's memory
 *   only and is never printed, written or sent anywhere else, and the recovery codes are dropped
 *   unread. While the run lasts the key answers later sign-ins too (an access token lives 15
 *   minutes; the Work client signs in again when one expires). Nobody holds the factor afterwards,
 *   so the account cannot reach Work's sensitive permissions again until an operator removes it
 *   with Identity's audited `operator-cli mfa-reset`.
 *
 * No rule is relaxed: Identity decides whether a factor is needed, and Work still checks `mfa`.
 */

import { createHmac } from 'node:crypto';

import { ConfigurationError } from './configuration-error.mjs';

export const MFA_CHALLENGE_COOKIE = '__Host-mx_mfa';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const DEFAULTS = { period: 30, digits: 6, algorithm: 'sha1' };

export const base32Decode = (input) => {
  const text = input.replace(/[\s=-]/g, '').toUpperCase();
  if (text === '' || /[^A-Z2-7]/.test(text)) {
    throw new ConfigurationError('The second-factor key is not base32.');
  }
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const character of text) {
    value = (value << 5) | BASE32.indexOf(character);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
};

/** The parameters an `otpauth://totp/...` URI names, or the defaults Identity uses. */
export const totpParameters = (uri) => {
  if (typeof uri !== 'string' || !uri.startsWith('otpauth://totp/')) return { ...DEFAULTS };
  const query = new URL(uri).searchParams;
  const period = Number(query.get('period') ?? DEFAULTS.period);
  const digits = Number(query.get('digits') ?? DEFAULTS.digits);
  const algorithm = (query.get('algorithm') ?? DEFAULTS.algorithm).toLowerCase();
  if (
    !Number.isInteger(period) ||
    period < 1 ||
    ![6, 7, 8].includes(digits) ||
    !['sha1', 'sha256', 'sha512'].includes(algorithm)
  ) {
    throw new Error('Identity offered a second factor this loader does not understand.');
  }
  return { period, digits, algorithm };
};

/** The TOTP code for `secret` (base32) at `at` (ms since the epoch). */
export const totp = (secret, at, parameters = DEFAULTS) => {
  const { period, digits, algorithm } = { ...DEFAULTS, ...parameters };
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1_000 / period)));
  const mac = createHmac(algorithm, base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** digits).padStart(digits, '0');
};

/**
 * The key from LOADER_TOTP_SECRET, or from LOADER_TOTP_SECRET_FILE (an owner-only file, the same
 * rule as LOADER_PASSWORD_FILE). Registered for redaction. `undefined` when neither is set.
 */
export const totpSecretOf = (config, io) => {
  let secret = config.totpSecret;
  if (secret === undefined && config.totpSecretFile !== undefined) {
    if ((io.fileMode(config.totpSecretFile) & 0o077) !== 0) {
      throw new ConfigurationError(
        'LOADER_TOTP_SECRET_FILE is readable by group or others; chmod 600 it.',
      );
    }
    secret = io.readFile(config.totpSecretFile).trim();
    if (secret === '') throw new ConfigurationError('LOADER_TOTP_SECRET_FILE is empty.');
  }
  if (secret !== undefined) io.secret?.(secret);
  return secret;
};

/** `name=value` of the cookie `name` among a response's Set-Cookie headers, or undefined. */
export const cookieValue = (response, name) => {
  const pair = response.headers
    .getSetCookie()
    .map((header) => header.split(';')[0])
    .find((entry) => entry.startsWith(`${name}=`));
  return pair === undefined ? undefined : pair.slice(name.length + 1);
};

const codeOf = async (response) => {
  try {
    const body = await response.json();
    return typeof body?.code === 'string' ? body.code : undefined;
  } catch {
    return undefined;
  }
};

/**
 * A code for a time step after the last one this run presented: Identity accepts each step once, so
 * a second sign-in inside the same 30 seconds waits for the next step.
 */
const freshCode = async (memory, secret, parameters, io) => {
  const now = io.now ?? Date.now;
  const sleep = io.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const stepMs = parameters.period * 1_000;
  let at = now();
  if (memory.lastStep !== undefined && Math.floor(at / stepMs) <= memory.lastStep) {
    await sleep((memory.lastStep + 1) * stepMs - at + 250);
    at = now();
  }
  memory.lastStep = Math.floor(at / stepMs);
  return totp(secret, at, parameters);
};

/**
 * Answers Identity's second-factor challenge after a right password. `login` is the 401 response of
 * `POST /api/auth/login`; `memory` lives as long as the run and holds a key this run set up.
 * Returns the response that set the session cookie, or undefined when there was no challenge.
 */
export const answerChallenge = async (config, io, login, memory = {}) => {
  const code = await codeOf(login);
  const challenge = cookieValue(login, MFA_CHALLENGE_COOKIE);
  if (challenge === undefined) return undefined;
  const post = (path, body) =>
    io.fetch(`${config.identity}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: config.identityOrigin,
        cookie: `${MFA_CHALLENGE_COOKIE}=${challenge}`,
      },
      body: JSON.stringify(body),
      redirect: 'manual',
    });

  if (code === 'AUTH_MFA_REQUIRED') {
    const secret = memory.secret ?? totpSecretOf(config, io);
    if (secret === undefined) {
      throw new ConfigurationError(
        'The loader account already has a second factor. Give its key in LOADER_TOTP_SECRET or ' +
          'LOADER_TOTP_SECRET_FILE, or have an operator remove it (Identity operator-cli mfa-reset) ' +
          'and run again with --mfa-enroll.',
      );
    }
    const parameters = memory.parameters ?? { ...DEFAULTS };
    const verified = await post('/api/auth/mfa/verify', {
      code: await freshCode(memory, secret, parameters, io),
    });
    if (verified.status !== 200) {
      throw new Error(`Identity second-factor check answered ${verified.status}`);
    }
    return verified;
  }

  if (code === 'AUTH_MFA_ENROLLMENT_REQUIRED') {
    if (!config.mfaEnroll) {
      throw new ConfigurationError(
        'Identity asks the loader account to set up a second factor first. Run with --mfa-enroll ' +
          'to set one up that only this run holds (README: "Two-step sign-in").',
      );
    }
    const started = await post('/api/auth/mfa/enrollment', {});
    if (started.status !== 200) {
      throw new Error(`Identity second-factor setup answered ${started.status}`);
    }
    const offer = await started.json();
    if (typeof offer?.secret !== 'string') {
      throw new Error('Identity second-factor setup answered without a key');
    }
    io.secret?.(offer.secret);
    const parameters = totpParameters(offer.uri);
    const confirmed = await post('/api/auth/mfa/enrollment/confirm', {
      code: await freshCode(memory, offer.secret, parameters, io),
    });
    if (confirmed.status !== 200) {
      throw new Error(`Identity second-factor confirmation answered ${confirmed.status}`);
    }
    if (cookieValue(confirmed, '__Host-mx_session') === undefined) {
      // The factor stands but Identity opened no session (the challenge was already spent, or the
      // session would not fit in a cookie): nobody holds the key once this run stops (review L-2).
      throw new Error(
        'Identity set up the second factor but opened no session. The factor now stands and ' +
          'nobody holds its key: an operator must remove it (operator-cli mfa-reset) before ' +
          'another run.',
      );
    }
    // The answer also carries recovery codes. They are not read, kept or printed. The key is kept
    // in memory only, for a sign-in later in this run.
    memory.secret = offer.secret;
    memory.parameters = parameters;
    io.write(
      'Two-step sign-in set up for the loader account; its key stayed in memory and is discarded ' +
        'when this run ends. A later run needs an operator reset first (operator-cli mfa-reset).',
    );
    return confirmed;
  }
  return undefined;
};
