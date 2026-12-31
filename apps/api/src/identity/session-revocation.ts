import { createHash } from 'node:crypto';

/**
 * Whether the Platform session behind a verified access token is still live (WK-02, ADR-0080).
 *
 * A JWT that verifies proves Identity issued it and that it has not expired. It cannot prove the
 * person has not signed out since, revoked that session from another device, reset their password
 * or been locked out — that state lives only in Identity, and before this a Work API honoured a
 * signed-out token for up to fifteen and a half minutes. This asks Identity's
 * `GET /api/auth/introspect`, which decides with the same gate (`resolvePrincipal`) every Identity
 * route uses, so there is one definition of "revoked" across the products.
 *
 * **The guarantee.** A positive answer is reused for at most `cacheMs`, measured from the moment
 * the question was *sent*, so every request this instance accepts is backed by an answer Identity
 * computed after `requestTime − cacheMs`. Hence: once Identity has committed a revocation at time R,
 * no request this instance receives after `R + cacheMs` is accepted with a token of that session.
 * Every instance asks Identity independently, so the bound holds per instance with no
 * coordination, and Identity's database is the only source of truth.
 *
 * **What can never happen.**
 * - A negative answer is never replaced by a positive one. It is kept until the token expires; a
 *   revoked session cannot be un-revoked in Identity, so the answer cannot change.
 * - A failure is never an answer. Timeout, network error, any status but 200, a body that is not
 *   exactly the expected shape, or an answer about some other subject, organisation or session:
 *   the request is refused and nothing is cached. This is fail-closed in every environment, not
 *   only in production; the only way to skip the check is to configure it off, which production
 *   refuses at startup.
 * - The token never reaches a log, an error or a cache key. Cache keys are SHA-256 digests.
 */

export interface SessionClaims {
  readonly sub: string;
  readonly tid: string;
  readonly sid: string;
  /** Seconds since the epoch. Nothing is cached past it. */
  readonly exp: number;
}

/**
 * What Identity said about a session. `grants` is present only when Identity answered them
 * (`?grants=munaxa-work`, ADR-0081): the session's current Platform grants, still untranslated.
 */
export type SessionAnswer =
  | { readonly active: false }
  | {
      readonly active: true;
      readonly grants?: readonly string[];
      /**
       * The account's sign-in address, present only when Identity also said it is checked
       * (`email_verified: true`: a used invitation or reset link, an operator's confirmation, or
       * company sign-in). An unchecked address is dropped here and never reaches a principal, so
       * nothing in Work can match an invitation to an address nobody proved they own.
       */
      readonly email?: string;
      /**
       * How many organisations the account is an active member of, as Identity counted it beside
       * the grants. Only for showing "Switch organisation" to somebody who has another one (owner,
       * 31 Dec 2026); never for a decision about access.
       */
      readonly organisations?: number;
    };

export interface SessionStatus {
  /** True only when Identity said, recently enough, that this exact session is live. */
  isActive(token: string, claims: SessionClaims): Promise<boolean>;
  /** The same question, with the grants Identity answered alongside it. */
  inspect(token: string, claims: SessionClaims): Promise<SessionAnswer>;
}

export type UnavailableReason =
  'timeout' | 'network' | `status-${number}` | 'malformed' | 'mismatch';

export interface IdentitySessionStatusOptions {
  readonly url: string;
  readonly cacheMs: number;
  readonly timeoutMs: number;
  readonly fetch?: typeof fetch;
  /** Milliseconds since the epoch, compared with a token's `exp`. Bound by tests. */
  readonly now?: () => number;
  /**
   * A clock that never steps backwards, for an answer's age. Defaults to `performance.now`, so an
   * NTP correction of the wall clock cannot stretch the window; a test that binds `now` alone gets
   * that clock for both.
   */
  readonly monotonic?: () => number;
  /** The most digests held. The oldest are dropped first; a dropped entry is simply asked again. */
  readonly maxEntries?: number;
  /** Told why Identity could not answer. Never told the token. */
  readonly onUnavailable?: (reason: UnavailableReason) => void;
}

interface Entry {
  readonly active: boolean;
  readonly grants?: readonly string[];
  readonly email?: string;
  readonly organisations?: number;
  /** On the monotonic clock: when the question this answers was sent. */
  readonly askedAt: number;
  /** Epoch milliseconds: the token's own expiry. Nothing is kept past it. */
  readonly expiresAt: number;
}

interface InFlight {
  readonly startedAt: number;
  readonly answer: Promise<SessionAnswer | undefined>;
}

const DEFAULT_MAX_ENTRIES = 10_000;
const INACTIVE: SessionAnswer = { active: false };

const digestOf = (token: string): string => createHash('sha256').update(token).digest('base64url');

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isStringList = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'string');

/**
 * Identity's answer about this token, or why it is not one. An "active" about anything but this
 * token's own subject, organisation and session is not an answer to the question that was asked,
 * and `grants`, when present, must be a list of strings or the whole answer is malformed.
 */
const answerFrom = (
  body: unknown,
  claims: SessionClaims,
): SessionAnswer | 'malformed' | 'mismatch' => {
  if (!isRecord(body) || typeof body.active !== 'boolean') return 'malformed';
  if (!body.active) return INACTIVE;
  const same = body.sub === claims.sub && body.tid === claims.tid && body.sid === claims.sid;
  if (!same) return 'mismatch';
  return liveAnswerFrom(body);
};

/** The parts of a live answer Work keeps: well-formed grants, and a checked address. */
const liveAnswerFrom = (body: Record<string, unknown>): SessionAnswer | 'malformed' => {
  if (body.grants !== undefined && !isStringList(body.grants)) return 'malformed';
  const email = checkedEmailOf(body);
  const organisations = organisationCountOf(body);
  return {
    active: true,
    ...(body.grants === undefined ? {} : { grants: body.grants }),
    ...(email === undefined ? {} : { email }),
    ...(organisations === undefined ? {} : { organisations }),
  };
};

/** A whole, non-negative `organisations`, or nothing: a strange value only hides the switch. */
const organisationCountOf = (body: Record<string, unknown>): number | undefined =>
  typeof body.organisations === 'number' &&
  Number.isSafeInteger(body.organisations) &&
  body.organisations >= 0
    ? body.organisations
    : undefined;

/** An address-shaped `email` that Identity said is checked, or nothing (walkthrough C-1). */
const checkedEmailOf = (body: Record<string, unknown>): string | undefined =>
  body.email_verified === true &&
  typeof body.email === 'string' &&
  body.email.length <= 254 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)
    ? body.email.trim().toLowerCase()
    : undefined;

/** What a remembered live answer keeps beside `active`: only the parts Identity gave. */
const keptParts = (
  answer: SessionAnswer & { readonly active: true },
): Pick<Entry, 'grants' | 'email' | 'organisations'> => ({
  ...(answer.grants === undefined ? {} : { grants: answer.grants }),
  ...(answer.email === undefined ? {} : { email: answer.email }),
  ...(answer.organisations === undefined ? {} : { organisations: answer.organisations }),
});

export class IdentitySessionStatus implements SessionStatus {
  readonly #url: string;
  readonly #cacheMs: number;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;
  readonly #now: () => number;
  readonly #monotonic: () => number;
  readonly #maxEntries: number;
  readonly #onUnavailable: ((reason: UnavailableReason) => void) | undefined;
  readonly #entries = new Map<string, Entry>();
  readonly #inFlight = new Map<string, InFlight>();

  public constructor(options: IdentitySessionStatusOptions) {
    this.#url = options.url;
    this.#cacheMs = options.cacheMs;
    this.#timeoutMs = options.timeoutMs;
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.#now = options.now ?? Date.now;
    this.#monotonic =
      options.monotonic ?? options.now ?? ((): number => globalThis.performance.now());
    this.#maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
    this.#onUnavailable = options.onUnavailable;
  }

  public async isActive(token: string, claims: SessionClaims): Promise<boolean> {
    return (await this.inspect(token, claims)).active;
  }

  public async inspect(token: string, claims: SessionClaims): Promise<SessionAnswer> {
    const key = digestOf(token);
    const now = this.#monotonic();
    const cached = this.#cached(key, now);
    if (cached !== undefined) return cached;

    // Join a question already on its way only if it was sent recently enough that its answer could
    // still be reused; otherwise ask again. Either way the answer was computed by Identity after
    // `now - cacheMs`, which is the guarantee.
    const pending = this.#inFlight.get(key);
    if (pending !== undefined && now - pending.startedAt <= this.#cacheMs) {
      return (await pending.answer) ?? INACTIVE;
    }

    const answer = this.#ask(token, claims);
    this.#inFlight.set(key, { startedAt: now, answer });
    try {
      return this.#settle(key, await answer, now, claims.exp);
    } finally {
      if (this.#inFlight.get(key)?.answer === answer) this.#inFlight.delete(key);
    }
  }

  /** Remembers an answer and says what it means now; a negative recorded meanwhile wins. */
  #settle(
    key: string,
    answered: SessionAnswer | undefined,
    askedAt: number,
    expiresAt: number,
  ): SessionAnswer {
    if (answered === undefined) return INACTIVE;
    this.#remember(key, answered, askedAt, expiresAt);
    return this.#entries.get(key)?.active === false ? INACTIVE : answered;
  }

  /** A remembered answer still usable at `now`, or `undefined` to ask. A negative never lapses. */
  #cached(key: string, now: number): SessionAnswer | undefined {
    const cached = this.#entries.get(key);
    if (cached === undefined) return undefined;
    if (!cached.active) return INACTIVE;
    const age = now - cached.askedAt;
    if (age >= 0 && age < this.#cacheMs && this.#now() < cached.expiresAt) {
      return {
        active: true,
        ...(cached.grants === undefined ? {} : { grants: cached.grants }),
        ...(cached.email === undefined ? {} : { email: cached.email }),
        ...(cached.organisations === undefined ? {} : { organisations: cached.organisations }),
      };
    }
    this.#entries.delete(key);
    return undefined;
  }

  /** An answer, or `undefined` for "Identity could not say", which refuses and is not kept. */
  async #ask(token: string, claims: SessionClaims): Promise<SessionAnswer | undefined> {
    const response = await this.#request(token);
    if (typeof response === 'string') return this.#unavailable(response);

    if (response.status !== 200) {
      // Drain without reading it into anything: the body is not needed and must not be logged.
      await response.body?.cancel().catch(() => undefined);
      return this.#unavailable(`status-${response.status}`);
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return this.#unavailable('malformed');
    }
    const answer = answerFrom(body, claims);
    return typeof answer === 'string' ? this.#unavailable(answer) : answer;
  }

  async #request(token: string): Promise<Response | 'timeout' | 'network'> {
    try {
      return await this.#fetch(this.#url, {
        method: 'GET',
        headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
    } catch (error) {
      const timedOut =
        error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      return timedOut ? 'timeout' : 'network';
    }
  }

  #remember(key: string, answer: SessionAnswer, askedAt: number, exp: number): void {
    const existing = this.#entries.get(key);
    if (existing !== undefined && !existing.active) return;
    if (answer.active && this.#monotonic() - askedAt >= this.#cacheMs) return;

    this.#entries.delete(key);
    this.#entries.set(key, {
      active: answer.active,
      ...(answer.active ? keptParts(answer) : {}),
      askedAt,
      expiresAt: exp * 1_000,
    });
    this.#evict();
  }

  /** Oldest first. Dropping a negative entry is safe: the next question gets the same answer. */
  #evict(): void {
    while (this.#entries.size > this.#maxEntries) {
      const oldest = this.#entries.keys().next().value;
      if (oldest === undefined) return;
      this.#entries.delete(oldest);
    }
  }

  /** Reports why Identity could not say, and returns the "could not say" answer. */
  #unavailable(reason: UnavailableReason): undefined {
    try {
      this.#onUnavailable?.(reason);
    } catch {
      // A reporter that throws must not turn a refusal into a 500.
    }
    return undefined;
  }
}

/** For a deployment that configured the check off. Accepts everything a signature accepts. */
export const SESSION_STATUS_UNCHECKED: SessionStatus = {
  isActive: () => Promise.resolve(true),
  inspect: () => Promise.resolve({ active: true }),
};
