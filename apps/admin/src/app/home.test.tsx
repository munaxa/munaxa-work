import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { browserCookies, signedIn } from '../test/setup';
import { translator } from '../shell/locale';
import { DESTINATIONS, PAGE_BUTTONS, hrefIn, labelOf } from '../shell/navigation';

import homePage from './page';

/**
 * The home screen, which used to be a card with a `Continue` button that continued to nothing.
 *
 * A control on the first screen anybody sees that does not do what it appears to do is the worst
 * place in a product to have one, and it was the only interactive element the portal had. What
 * replaced it has to actually reach every screen, in both languages — so that is what is asserted.
 */

const en = translator('en');
const ar = translator('ar');

const render = async (lang?: string): Promise<string> =>
  renderToStaticMarkup(
    (await homePage({
      searchParams: Promise.resolve(lang === undefined ? {} : { lang }),
    })) as ReactNode,
  );

const escaped = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#x27;');

describe('the home screen', () => {
  it('links to every screen the portal has', async () => {
    const markup = await render();

    // Attendance's parts are buttons on its own page (owner test 9 Dec), not rail links.
    const onPage = new Set(PAGE_BUTTONS.map((button) => button.key));
    for (const destination of DESTINATIONS.filter((entry) => !onPage.has(entry.key))) {
      const href = escaped(hrefIn(destination.href, 'en'));
      expect([destination.key, markup.includes(`href="${href}"`)]).toEqual([destination.key, true]);
      expect([destination.key, markup.includes(escaped(en(labelOf(destination))))]).toEqual([
        destination.key,
        true,
      ]);
    }
  });

  it('carries the reader’s language into every link', async () => {
    const markup = await render('ar');

    expect(markup).toContain('href="/people?lang=ar"');
    expect(markup).toContain(ar('admin.nav.people'));
  });

  it('falls back to the reference language rather than failing on an unknown one', async () => {
    const markup = await render('fr');

    expect(markup).toContain('href="/people?lang=en"');
  });

  it('offers no set-up step to a reader whose grants are unknown', async () => {
    // "Get started" lists only the steps the person's role can do (C-2). With no profile there are
    // no grants to show a step for, so the card is absent rather than full of links that refuse.
    const markup = await render();

    expect(markup).not.toContain(escaped(en('admin.home.getStarted')));
    expect(markup).toContain(escaped(en('admin.home.title')));
  });

  it('shows a reader with no session the way in, not the workspace', async () => {
    // The one test here that is about who is looking rather than what is on the screen. It was
    // written when nobody could be signed in at all; now that somebody can be, the notice it
    // asserts belongs to the signed-out reader specifically.
    browserCookies();
    try {
      const markup = await render();

      expect(markup).toContain(escaped(en('admin.access.signedOut.title')));
      expect(markup).toContain(escaped(en('admin.access.signedOut.detail')));
      for (const destination of DESTINATIONS) {
        expect([destination.href, markup.includes(`href="${destination.href}`)]).toEqual([
          destination.href,
          false,
        ]);
      }
    } finally {
      signedIn();
    }
  });

  it('has no button, form or input: nothing here does nothing', async () => {
    const markup = (await render()).toLowerCase();

    for (const control of ['<form', '<button', '<input', '<select', 'onclick']) {
      expect([control, markup.includes(control)]).toEqual([control, false]);
    }
  });

  describe('for a person whose role is known', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    const profile = (grants: readonly string[]): void => {
      vi.stubGlobal('fetch', (input: string) =>
        Promise.resolve(
          input.endsWith('/session/me')
            ? new Response(
                JSON.stringify({
                  tenantId: 't-1',
                  membershipId: 'm-1',
                  grants,
                  displayName: { en: 'Lina Khoury', ar: 'لينا خوري' },
                  organizationName: { en: 'Nour Logistics', ar: 'نور للخدمات اللوجستية' },
                }),
                { status: 200, headers: { 'content-type': 'application/json' } },
              )
            : input.includes('/employments?')
              ? // A new company: no job yet, so the set-up steps are shown (owner test 10 Dec 2026).
                new Response(JSON.stringify({ items: [], total: 0 }), {
                  status: 200,
                  headers: { 'content-type': 'application/json' },
                })
              : new Response('', { status: 404 }),
        ),
      );
    };

    it('greets them by name, names the company and lists the set-up steps they can do', async () => {
      profile(['organization.unit.manage', 'people.person.manage', 'people.person.read']);

      const markup = await render();

      expect(markup).toContain('Welcome, Lina Khoury');
      expect(markup).toContain('Nour Logistics');
      expect(markup).toContain('href="/organization/setup?lang=en"');
      expect(markup).toContain('href="/people/new?lang=en"');
      // Not permitted to set up leave, so the step is not offered.
      expect(markup).not.toContain('href="/leave/setup?lang=en"');
    });

    it('links only to the screens their role can open', async () => {
      profile(['people.person.read']);

      const markup = await render();

      expect(markup).toContain('href="/people?lang=en"');
      expect(markup).not.toContain('href="/payroll?lang=en"');
    });

    /** The redesign's "Needs your decision": the reader's own queue, each item opening its page. */
    it('lists what is waiting for their decision, each linking to its approval', async () => {
      vi.stubGlobal('fetch', (input: string) => {
        if (input.endsWith('/session/me')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                tenantId: 't-1',
                membershipId: 'm-1',
                grants: ['workflow.approval.read-own'],
                displayName: { en: 'Lina Khoury' },
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
          );
        }
        if (input.includes('/workflow/approvals/pending')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                items: [
                  {
                    stepId: 's-1',
                    instanceId: 'i-1',
                    ordinal: 1,
                    subjectType: 'leave.request',
                    subjectId: 'l-1',
                    definitionCode: 'annual-leave',
                    startedOn: '2026-11-30T08:00:00Z',
                    version: 1,
                  },
                ],
                total: 3,
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
          );
        }
        return Promise.resolve(new Response('', { status: 404 }));
      });

      const markup = await render();

      expect(markup).toContain(escaped(en('admin.home.decisions')));
      expect(markup).toContain('href="/approvals/i-1?lang=en"');
      expect(markup).toContain(escaped(en('admin.home.waiting.approval')));
      // The figure is the server's total, not the length of the page shown.
      expect(markup).toContain('>3<');
    });
  });
});
