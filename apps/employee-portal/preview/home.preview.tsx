import { mkdirSync, writeFileSync } from 'node:fs';
import type { ReactNode } from 'react';
import { renderToReadableStream } from 'react-dom/server.edge';
import { describe, it, vi } from 'vitest';
import { BrandProvider } from '@munaxa/ui';

import homePage from '../src/app/page';

vi.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) => (name.includes('session') ? { value: 'preview' } : undefined),
    }),
  headers: () => Promise.resolve(new Headers()),
}));

const OUT = process.env['PREVIEW_OUT'] ?? 'preview-out';
const TYPE = '01900000-0000-7000-8000-00000000y001';
const SICK = '01900000-0000-7000-8000-00000000y002';

const leaveType = (leaveTypeId: string, code: string, en: string, ar: string) => ({
  leaveTypeId,
  code,
  name: { en, ar },
  unit: 'day',
  paidTreatmentCode: 'PAID',
  accrues: true,
  requiresAttachment: false,
  requiresReplacement: false,
  requiresContact: false,
  requiresAddress: false,
  status: 'published',
  versionNumber: 1,
});

const balance = (leaveTypeId: string, available: number) => ({
  employmentId: 'e-1',
  leaveTypeId,
  leaveYearStart: '2026-01-01',
  leaveYearEnd: '2026-12-31',
  openingMinutes: 0,
  accruedMinutes: 9600,
  carriedInMinutes: 0,
  consumedMinutes: 9600 - available,
  adjustedMinutes: 0,
  expiredMinutes: 0,
  carriedOutMinutes: 0,
  availableMinutes: available,
  pendingMinutes: 0,
  version: 1,
});

const ANSWERS: readonly (readonly [string, unknown])[] = [
  [
    '/me/leave/profile',
    {
      employment: {
        employmentId: 'e-1',
        employmentNumber: 'EMP-000417',
        name: { en: 'Layla Haddad', ar: 'ليلى حداد' },
      },
      manager: { employmentId: 'e-2', name: { en: 'Omar Saleh', ar: 'عمر صالح' } },
      directReports: 3,
    },
  ],
  ['/me/leave/balances', { items: [balance(TYPE, 7200), balance(SICK, 4800)], total: 2 }],
  [
    '/me/leave/types',
    {
      items: [
        leaveType(TYPE, 'ANNUAL', 'Annual leave', 'إجازة سنوية'),
        leaveType(SICK, 'SICK', 'Sick leave', 'إجازة مرضية'),
      ],
      total: 2,
    },
  ],
  ['/me/leave/requests', { items: [], total: 0 }],
  ['/me/payroll/payslips', { items: [] }],
];

describe('preview', () => {
  it('renders the employee home', async () => {
    vi.stubGlobal('fetch', (input: string) => {
      const url = String(input);
      const hit = ANSWERS.find(([path]) => url.split('?')[0]?.endsWith(path));
      return Promise.resolve(
        hit === undefined
          ? new Response('', { status: 404 })
          : new Response(JSON.stringify(hit[1]), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
      );
    });
    mkdirSync(OUT, { recursive: true });
    for (const lang of ['en', 'ar']) {
      const page = (await homePage({ searchParams: Promise.resolve({ lang }) })) as ReactNode;
      const stream = await renderToReadableStream(
        <BrandProvider product="work">{page}</BrandProvider>,
      );
      await stream.allReady;
      const markup = await new Response(stream).text();
      writeFileSync(
        `${OUT}/employee-home-${lang}.html`,
        `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="portal.css"></head><body class="bg-background text-foreground">${markup}</body></html>`,
      );
    }
  });
});
