'use client';

import { useEffect, type ReactNode } from 'react';

import { IDENTITY_REFRESH_PATH } from './session';

/**
 * Keeps a person who is working signed in (owner asks 6 and 7 Dec 2026: "it signs me out while
 * working", "the admin website times out quickly").
 *
 * Identity ends a session fifteen minutes after it was last *renewed*, not after the person last
 * did something: reading pages through the Work API does not count. The first version renewed only
 * after eight minutes on one page, and its clock restarted on every page opened, so a person moving
 * between screens never renewed at all. Measured on Testing, 7 Dec: signed in 08:32, worked until
 * 08:44, stepped away, came back at 08:57 after thirteen quiet minutes and was signed out, because
 * the session had not been renewed since 08:32.
 *
 * Now the clock starts when the access token was issued (`renewedAt`, read by the server from the
 * cookie), and any key, click, touch or scroll more than `RENEW_MS` after the last renewal renews
 * at once. Identity's idle clock therefore trails the person's own by at most `RENEW_MS`, so the
 * fifteen-minute idle limit means about fifteen minutes away from the keyboard. An untouched screen
 * is never renewed, so it still signs out.
 *
 * The admin's keep-alive, the same on this website. Security review of munaxa-work#121: tabs share
 * one renewal through a Web Lock and the last renewal
 * time in `localStorage`, because two refreshes of one token at once look like token reuse and end
 * the session; a refusal (401/403) stops this for the page, leaving the refresh page to decide.
 */

const RENEW_MS = 2 * 60 * 1000;
const CHECK_MS = 30 * 1000;
const LOCK = 'munaxa-work-refresh';
const LAST_RENEWED = 'munaxa-work-last-refresh';
const EVENTS = ['keydown', 'pointerdown', 'touchstart', 'scroll', 'input'] as const;

const lastRenewed = (fallback: number): number => {
  try {
    const stored = Number(window.localStorage.getItem(LAST_RENEWED));
    return Number.isFinite(stored) && stored > 0 ? stored : fallback;
  } catch {
    return fallback;
  }
};

const remember = (at: number): void => {
  try {
    window.localStorage.setItem(LAST_RENEWED, String(at));
  } catch {
    // Storage refused (private mode): this tab still renews on its own clock.
  }
};

/** Runs `work` holding the shared lock where the browser has one, else directly. */
const exclusively = async (work: () => Promise<void>): Promise<void> => {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (locks === undefined) {
    await work();
    return;
  }
  await locks.request(LOCK, work);
};

export const SessionKeepAlive = ({
  renewedAt,
}: {
  /** When the current access token was issued; the page's opening time when unreadable. */
  readonly renewedAt?: number;
}): ReactNode => {
  useEffect(() => {
    const opened = Date.now();
    // Opening a page is activity: the person is here.
    let lastActive = opened;
    let stopped = false;
    let busy = false;

    const anchor = (): number => Math.max(renewedAt ?? opened, lastRenewed(0));
    // Renew only for activity since the last renewal, and not more often than `RENEW_MS`.
    const due = (): boolean => {
      const last = anchor();
      return !stopped && lastActive > last && Date.now() - last >= RENEW_MS;
    };

    const renew = async (): Promise<void> => {
      if (busy) return;
      busy = true;
      try {
        await exclusively(async () => {
          // Another tab may have renewed while this one waited for the lock.
          if (!due()) return;
          const response = await window.fetch(IDENTITY_REFRESH_PATH, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          });
          if (response.ok) remember(Date.now());
          else if (response.status === 401 || response.status === 403) stopped = true;
        });
      } catch {
        // Identity did not answer; the next check tries again.
      } finally {
        busy = false;
      }
    };

    const onActivity = (): void => {
      lastActive = Date.now();
      if (due()) void renew();
    };

    for (const name of EVENTS) {
      window.addEventListener(name, onActivity, { passive: true, capture: true });
    }
    const timer = window.setInterval(() => {
      if (due()) void renew();
    }, CHECK_MS);

    return () => {
      for (const name of EVENTS) window.removeEventListener(name, onActivity, { capture: true });
      window.clearInterval(timer);
    };
  }, [renewedAt]);

  return null;
};
