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
 * While the person is using the page (a key, a click, a touch or a scroll in the last
 * `ACTIVE_MS`), this renews the session every `RENEW_MS` through the same Identity endpoint the
 * refresh page uses. Nobody using the page means no renewal, so an unattended screen still signs out
 * on Identity's own idle limit. A refusal is left to the refresh page on the next navigation.
 */

const RENEW_MS = 8 * 60 * 1000;
const ACTIVE_MS = 10 * 60 * 1000;
const CHECK_MS = 30 * 1000;
const EVENTS = ['keydown', 'pointerdown', 'touchstart', 'scroll', 'input'] as const;

export const SessionKeepAlive = (): ReactNode => {
  useEffect(() => {
    let lastActive = Date.now();
    let lastRenewed = Date.now();
    let busy = false;

    const renew = async (): Promise<void> => {
      if (busy) return;
      busy = true;
      try {
        const response = await window.fetch(IDENTITY_REFRESH_PATH, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        });
        if (response.ok) lastRenewed = Date.now();
      } catch {
        // Identity did not answer; the next check tries again.
      } finally {
        busy = false;
      }
    };

    const due = (): boolean =>
      Date.now() - lastRenewed >= RENEW_MS && Date.now() - lastActive <= ACTIVE_MS;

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
