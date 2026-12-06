'use client';

import { useEffect, type ReactNode } from 'react';

import { IDENTITY_REFRESH_PATH } from './session-continuity';

/**
 * Keeps a person who is working signed in (owner ask 6 Dec 2026: "it signs me out while working").
 *
 * The access cookie lasts fifteen minutes and was renewed only when a page was opened after it had
 * run out. Somebody filling in one long form (drawing a work site, choosing people for a rule) opened
 * no page for longer than that, so the form was sent with an expired cookie and they were told they
 * were signed out; Identity's fifteen-minute idle limit then ended the session too.
 *
 * While the person is using the page (a key, a click, a touch or a scroll in the last `ACTIVE_MS`),
 * this renews the session at most every `RENEW_MS` through the same Identity endpoint the refresh
 * page uses. An untouched screen is not renewed, so it still signs out on Identity's idle limit.
 *
 * Security review of munaxa-work#121: tabs share one renewal through a Web Lock and the last renewal
 * time in `localStorage`, because two refreshes of one token at once look like token reuse and end
 * the session; a refusal (401/403) stops this for the page, leaving the refresh page to decide.
 */

const RENEW_MS = 8 * 60 * 1000;
const ACTIVE_MS = 3 * 60 * 1000;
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

export const SessionKeepAlive = (): ReactNode => {
  useEffect(() => {
    const opened = Date.now();
    let lastActive = opened;
    let stopped = false;
    let busy = false;

    const due = (): boolean =>
      !stopped &&
      Date.now() - lastRenewed(opened) >= RENEW_MS &&
      Date.now() - lastActive <= ACTIVE_MS;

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
  }, []);

  return null;
};
