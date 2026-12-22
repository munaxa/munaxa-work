import { randomBytes, timingSafeEqual } from 'node:crypto';

import type { Config } from '../config.js';
import type { RawReading } from '../normalize.js';

/**
 * Sessions of the settings website, kept in memory only (a service restart signs everyone out).
 * Each has its own anti-forgery token. Signing in starts a new session, so an id seen before
 * signing in is worth nothing after.
 */

export const COOKIE = 'mx_connector';
const IDLE_MS = 30 * 60_000;
const MAX_SESSIONS = 50;

export interface Session {
  readonly id: string;
  readonly csrf: string;
  signedIn: boolean;
  lastMs: number;
  flash?: { tone: 'ok' | 'bad' | 'info'; text: string };
  tested?: readonly RawReading[];
  /** What was typed on the source page before a switch, shown once and never saved. */
  draft?: Config;
}

const token = (): string => randomBytes(32).toString('base64url');

export const sameToken = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export class Sessions {
  private readonly all = new Map<string, Session>();

  public constructor(private readonly now: () => number = Date.now) {}

  public find(id: string | undefined): Session | undefined {
    if (id === undefined) return undefined;
    const session = this.all.get(id);
    if (session === undefined) return undefined;
    if (this.now() - session.lastMs > IDLE_MS) {
      this.all.delete(id);
      return undefined;
    }
    session.lastMs = this.now();
    return session;
  }

  public start(signedIn: boolean): Session {
    if (this.all.size >= MAX_SESSIONS) {
      const oldest = [...this.all.values()].sort((a, b) => a.lastMs - b.lastMs)[0];
      if (oldest !== undefined) this.all.delete(oldest.id);
    }
    const session: Session = { id: token(), csrf: token(), signedIn, lastMs: this.now() };
    this.all.set(session.id, session);
    return session;
  }

  public end(id: string): void {
    this.all.delete(id);
  }

  /** After a password change: everyone else is signed out. */
  public endAllBut(id: string): void {
    for (const key of [...this.all.keys()]) if (key !== id) this.all.delete(key);
  }
}

/** Five wrong passwords lock signing in for five minutes, then each further one doubles it. */
export class SignInLimit {
  private failures = 0;
  private lockedUntil = 0;

  public constructor(private readonly now: () => number = Date.now) {}

  /** Minutes still locked, or 0. */
  public lockedMinutes(): number {
    const left = this.lockedUntil - this.now();
    return left > 0 ? Math.ceil(left / 60_000) : 0;
  }

  public failed(): void {
    this.failures += 1;
    if (this.failures >= 5) {
      this.lockedUntil = this.now() + 5 * 60_000 * 2 ** Math.min(this.failures - 5, 6);
    }
  }

  public succeeded(): void {
    this.failures = 0;
    this.lockedUntil = 0;
  }
}
