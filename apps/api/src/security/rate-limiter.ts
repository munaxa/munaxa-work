/**
 * A sliding-window request counter, in memory (M-5).
 *
 * Two fixed windows weighted by how far the current one has run: the standard approximation of a
 * sliding log, which smooths the burst a plain fixed window allows at its boundary and costs two
 * integers per key instead of a timestamp per request.
 *
 * **Per process.** Testing runs one API task; with more, each task enforces its own limit, so the
 * effective ceiling is the limit times the task count. That is stated rather than hidden, and the
 * class sits behind `RateLimitStore` so a shared store (Valkey, as Identity uses) can replace it
 * without touching a caller.
 *
 * **Bounded.** At `maxKeys` the least recently touched key is dropped, so a flood of distinct
 * addresses cannot grow memory without limit. Dropping a key forgets its count, which errs toward
 * admitting a request rather than refusing one that was within its limit.
 */

export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly limit: number;
  readonly remaining: number;
  /** Seconds until the current window ends. */
  readonly resetSeconds: number;
}

export interface RateLimitStore {
  hit(key: string, limit: number, windowMs: number, now: number): RateLimitDecision;
  /**
   * Whether one more hit would be allowed, without counting it. Optional: a store without it is
   * only ever asked to count, and nothing is refused ahead of the count.
   */
  peek?(key: string, limit: number, windowMs: number, now: number): RateLimitDecision;
}

interface Counter {
  windowStart: number;
  current: number;
  previous: number;
}

export class SlidingWindowRateLimiter implements RateLimitStore {
  readonly #counters = new Map<string, Counter>();

  public constructor(private readonly maxKeys = 50_000) {}

  public hit(key: string, limit: number, windowMs: number, now: number): RateLimitDecision {
    const windowStart = now - (now % windowMs);
    const counter = this.#advance(key, windowStart, windowMs);
    const elapsed = (now - windowStart) / windowMs;
    const weighted = counter.previous * (1 - elapsed) + counter.current;
    const resetSeconds = Math.max(1, Math.ceil((windowStart + windowMs - now) / 1_000));

    if (weighted + 1 > limit) {
      return { allowed: false, limit, remaining: 0, resetSeconds };
    }

    counter.current += 1;
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, Math.floor(limit - weighted - 1)),
      resetSeconds,
    };
  }

  /** What `hit` would answer now, without counting this call. */
  public peek(key: string, limit: number, windowMs: number, now: number): RateLimitDecision {
    const windowStart = now - (now % windowMs);
    const existing = this.#counters.get(key);
    let previous = 0;
    let current = 0;
    if (existing !== undefined && existing.windowStart === windowStart) {
      previous = existing.previous;
      current = existing.current;
    } else if (existing !== undefined && existing.windowStart === windowStart - windowMs) {
      previous = existing.current;
    }
    const elapsed = (now - windowStart) / windowMs;
    const weighted = previous * (1 - elapsed) + current;
    const resetSeconds = Math.max(1, Math.ceil((windowStart + windowMs - now) / 1_000));
    const allowed = weighted + 1 <= limit;

    return {
      allowed,
      limit,
      remaining: allowed ? Math.max(0, Math.floor(limit - weighted - 1)) : 0,
      resetSeconds,
    };
  }

  /** How many keys are held. For tests and for a memory gauge. */
  public get size(): number {
    return this.#counters.size;
  }

  #advance(key: string, windowStart: number, windowMs: number): Counter {
    const existing = this.#counters.get(key);
    // Delete and re-insert so the map's insertion order is recency order, which makes the oldest
    // key the first one an iterator returns.
    if (existing !== undefined) this.#counters.delete(key);

    let counter: Counter;
    if (existing === undefined) {
      counter = { windowStart, current: 0, previous: 0 };
    } else if (existing.windowStart === windowStart) {
      counter = existing;
    } else if (existing.windowStart === windowStart - windowMs) {
      counter = { windowStart, current: 0, previous: existing.current };
    } else {
      counter = { windowStart, current: 0, previous: 0 };
    }

    this.#counters.set(key, counter);
    this.#evict();
    return counter;
  }

  #evict(): void {
    while (this.#counters.size > this.maxKeys) {
      const oldest = this.#counters.keys().next();
      if (oldest.done === true) return;
      this.#counters.delete(oldest.value);
    }
  }
}
