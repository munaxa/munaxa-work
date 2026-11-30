import { mkdirSync, writeFileSync } from 'node:fs';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, vi } from 'vitest';
import { BrandProvider } from '@munaxa/ui';

import homePage from '../src/app/page';
import attendancePage from '../src/app/attendance/page';
import employeeRecordPage from '../src/app/employment/[employmentId]/page';
import { SCREEN_PERMISSIONS } from '../src/shell/navigation';
import { WorkspaceShell } from '../src/shell/workspace-shell';
import { aFullRegister, aDayDetail } from '../src/attendance/attendance.fixture';
import {
  aBalance,
  aCareerSummary,
  aClearance,
  aContract,
  aDocument,
  aLeaveType,
  aLearningHistory,
  aProfile,
  aReportingLine,
  aViolation,
  anAssignment,
  anAttendanceDay,
  anEmployment,
  anIssuedLetter,
} from '../src/employment/record.fixture';

const where = vi.hoisted(() => ({ path: '/', query: '' }));

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => where.path,
  useSearchParams: () => new URLSearchParams(where.query),
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));

const OUT = process.env['PREVIEW_OUT'] ?? 'preview-out';
const BASE = 'http://127.0.0.1:3000/api/v1';
const EMPLOYMENT_ID = '01900000-0000-7000-8000-00000000e001';

const grants = [
  ...Object.values(SCREEN_PERMISSIONS).flat(),
  'attendance.recalculate',
  'people.person.manage',
  'employment.employment.manage',
];

const session = {
  tenantId: 't-1',
  membershipId: 'm-1',
  grants,
  displayName: { en: 'Lina Khoury', ar: 'لينا خوري' },
  organizationName: { en: 'Amman Trading Co.', ar: 'شركة عمّان التجارية' },
};

const register = aFullRegister();
const detail = aDayDetail();

type Table = readonly (readonly [string, () => unknown])[];

const HOME: Table = [
  [
    '/workflow/approvals/pending',
    () => ({
      items: [
        ['leave.request', 'annual-leave', '2026-11-30'],
        ['recruitment.requisition', 'requisition', '2026-11-29'],
        ['leave.request', 'sick-leave', '2026-11-28'],
      ].map(([subjectType, definitionCode, day], index) => ({
        stepId: `s-${String(index)}`,
        instanceId: `i-${String(index)}`,
        ordinal: 1,
        subjectType,
        subjectId: `x-${String(index)}`,
        definitionCode,
        startedOn: `${String(day)}T08:00:00Z`,
        version: 1,
      })),
      total: 7,
    }),
  ],
  ['/attendance/dashboard', () => register.dashboard],
];

const ATTENDANCE: Table = [
  ['/attendance/dashboard', () => register.dashboard],
  ['/attendance/reconciliation', () => register.reconciliation],
  ['/attendance/days', () => register.days],
  ['/attendance/exceptions', () => register.exceptions],
  ['/attendance/corrections', () => detail.corrections],
  ['/attendance/roster', () => register.roster],
  ['/attendance/shifts', () => register.shifts],
  ['/attendance/schedules', () => register.schedules],
  ['/employments/', () => ({ employment: detail.employment, assignments: [] })],
];

const RECORD: Table = [
  ['/assignments', () => ({ items: [anAssignment()] })],
  ['/reporting-lines', () => ({ items: [aReportingLine()] })],
  ['/contracts', () => ({ items: [aContract()] })],
  [
    '/employments/',
    () => ({ asOf: '2026-03-15T00:00:00.000Z', employment: anEmployment(), assignments: [] }),
  ],
  ['/people/', aProfile],
  ['/documents', () => ({ items: [aDocument()] })],
  ['/letters/issued', () => ({ items: [anIssuedLetter()] })],
  ['/leave/balances', () => ({ items: [aBalance()] })],
  ['/leave/types', () => ({ items: [aLeaveType()] })],
  ['/attendance/days', () => ({ items: [anAttendanceDay()] })],
  ['/career/summary', aCareerSummary],
  ['/learning/history', aLearningHistory],
  ['/relations/violations', () => ({ items: [aViolation()] })],
  ['/assets/custody/clearance', aClearance],
];

const answer = (table: Table): void => {
  vi.stubGlobal('fetch', (input: string) => {
    const path = String(input).slice(BASE.length).split('?')[0] ?? '';
    const body =
      path === '/session/me'
        ? session
        : table.find(([prefix]) => path.startsWith(prefix) || path.endsWith(prefix))?.[1]();
    return Promise.resolve(
      body === undefined
        ? new Response('', { status: 404 })
        : new Response(JSON.stringify(body), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
    );
  });
};

const write = (name: string, language: 'en' | 'ar', body: string): void => {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(
    `${OUT}/${name}.html`,
    `<!doctype html><html lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="admin.css"></head><body class="bg-background text-foreground">${body}</body></html>`,
  );
};

const screen = async (
  name: string,
  table: Table,
  path: string,
  parameters: Record<string, string>,
  page: (parameters: Record<string, string>) => Promise<unknown>,
): Promise<void> => {
  answer(table);
  where.path = path;
  where.query = new URLSearchParams(parameters).toString();
  const language = parameters['lang'] === 'ar' ? 'ar' : 'en';
  const content = (await page(parameters)) as ReactNode;
  const markup = renderToStaticMarkup(
    <BrandProvider product="work">
      <WorkspaceShell
        session={{
          signedIn: true,
          signOutDestination: '/',
          grants,
          displayName: session.displayName,
          organizationName: session.organizationName,
        }}
        fallbackLanguage={language}
      >
        {content}
      </WorkspaceShell>
    </BrandProvider>,
  );
  write(name, language, markup);
};

const searchParams = (parameters: Record<string, string>) => ({
  searchParams: Promise.resolve(parameters),
});

describe('preview', () => {
  it('renders the admin screens', async () => {
    for (const lang of ['en', 'ar']) {
      await screen(`admin-home-${lang}`, HOME, '/', { lang }, (p) => homePage(searchParams(p)));
      await screen(`attendance-${lang}`, ATTENDANCE, '/attendance', { lang }, (p) =>
        attendancePage(searchParams(p)),
      );
      await screen(
        `profile-${lang}`,
        RECORD,
        `/employment/${EMPLOYMENT_ID}`,
        { lang, tab: 'overview' },
        (p) =>
          employeeRecordPage({
            params: Promise.resolve({ employmentId: EMPLOYMENT_ID }),
            ...searchParams(p),
          }),
      );
    }
    await screen('attendance-days-en', ATTENDANCE, '/attendance', { lang: 'en', view: 'days' }, (p) =>
      attendancePage(searchParams(p)),
    );
    await screen(
      'profile-leave-en',
      RECORD,
      `/employment/${EMPLOYMENT_ID}`,
      { lang: 'en', tab: 'leave' },
      (p) =>
        employeeRecordPage({
          params: Promise.resolve({ employmentId: EMPLOYMENT_ID }),
          ...searchParams(p),
        }),
    );
  });
});
