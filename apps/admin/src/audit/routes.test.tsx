import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import auditPage from '../app/audit/page';
import { translator } from '../shell/locale';

/**
 * The HR audit screen (M-8): who saw an identity number, who changed pay or leave by hand.
 *
 * Each trail is its own read behind its own permission, so one refused trail says so while the
 * others render, and a screen nobody could read says why once.
 */

const BASE = 'http://127.0.0.1:3000/api/v1';
const en = translator('en');
const unescaped = (markup: string): string => markup.replaceAll('&#x27;', "'");

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

const DISCLOSURES = {
  items: [
    {
      disclosureId: 'd-1',
      personId: '0190a000-0000-7000-8000-000000000001',
      personName: { en: 'Omar Haddad', ar: 'عمر حداد' },
      identifierType: 'national-id',
      actor: 'user:0190a000-0000-7000-8000-0000000000aa',
      actorName: { en: 'Lina Khoury', ar: 'لينا خوري' },
      disclosedAt: '2026-11-29T20:00:00.000Z',
    },
  ],
  total: 1,
};

const render = async (lang?: string): Promise<string> =>
  renderToStaticMarkup(
    (await auditPage({
      searchParams: Promise.resolve(lang === undefined ? {} : { lang }),
    })) as ReactNode,
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the audit route', () => {
  it('names who saw whose identity number, and when, in Amman time', async () => {
    vi.stubGlobal('fetch', (input: string) => {
      const path = input.slice(BASE.length);
      if (path.startsWith('/audit/identifier-disclosures'))
        return Promise.resolve(json(DISCLOSURES));
      if (path.startsWith('/compensation/adjustments'))
        return Promise.resolve(json({ items: [], total: 0 }));
      return Promise.resolve(new Response('', { status: 403 }));
    });

    const markup = unescaped(await render());

    expect(markup).toContain('Lina Khoury');
    expect(markup).toContain('Omar Haddad');
    expect(markup).toContain('national-id');
    expect(markup).toContain('29/11/2026');
    // Compensation answered with nothing; leave was refused. Two different sentences.
    expect(markup).toContain(en('admin.audit.pay.empty'));
    expect(markup).toContain(en('admin.audit.withheld'));
  });

  it('says once why nothing could be read', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 403 })));

    const markup = unescaped(await render());

    expect(markup).toContain(en('admin.access.withheld.detail'));
    expect(markup).not.toContain(en('admin.audit.withheld'));
  });

  it('opens right to left in Arabic', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(json(DISCLOSURES)));

    const markup = await render('ar');

    expect(markup).toContain('dir="rtl"');
    expect(markup).toContain('عمر حداد');
  });
});
