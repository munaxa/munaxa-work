import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Imported camelCase and *called* rather than rendered as JSX: it is an async server component, so
// a test awaits it to get the element tree. PascalCase would be the JSX convention, which the
// portal's naming rule reserves for values used as components — and this one never is.
import workflowPage from '../app/workflow/page';
import { translator } from './locale';
import { translator as adminTranslator } from '../shell/locale';

/**
 * The route itself, rendered as Next renders it.
 *
 * The section suites assert each workspace in isolation; this asserts the three things only the page
 * owns — that `?lang=ar` switches the language *and* the direction of the `<main>` element together,
 * that every workspace is actually mounted on it rather than merely importable, and that the whole
 * rendered page offers nothing to click.
 */

const en = translator('en');
const adminEn = adminTranslator('en');
const adminAr = adminTranslator('ar');

const empty = (): void => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ items: [], total: 0 }),
      }),
    ),
  );
};

describe('the /workflow route', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders left to right in English, with the English heading', async () => {
    empty();
    const markup = renderToStaticMarkup(await workflowPage({}));

    expect(markup).toContain('dir="ltr"');
    expect(markup).not.toContain('dir="rtl"');
    expect(markup).toContain(en('workflow.label.workflow'));
  });

  it('renders right to left for ?lang=ar, with the Arabic heading', async () => {
    empty();
    const markup = renderToStaticMarkup(
      await workflowPage({ searchParams: Promise.resolve({ lang: 'ar' }) }),
    );

    expect(markup).toContain('dir="rtl"');
    expect(markup).not.toContain('dir="ltr"');
    expect(markup).toContain(adminAr('admin.flows.title'));
    expect(markup).not.toContain(adminEn('admin.flows.title'));
  });

  it('falls back to English for an unknown language rather than rendering keys', async () => {
    empty();
    const markup = renderToStaticMarkup(
      await workflowPage({ searchParams: Promise.resolve({ lang: 'fr' }) }),
    );

    expect(markup).toContain('dir="ltr"');
    expect(markup).not.toContain('workflow.label.');
    expect(markup).not.toContain('workflow.withheld.');
    expect(markup).not.toContain('workflow.provided.');
  });

  /**
   * Owner, 13 Dec 2026: the page is redesigned into tabs. The Workflows tab lists every approval
   * with its steps; the workspace sections live on the tab they belong to.
   */
  it('lists every approval on the Workflows tab, the fixed ones included', async () => {
    empty();
    const markup = renderToStaticMarkup(await workflowPage({}));

    for (const key of [
      'admin.flows.fixed.punch.title',
      'admin.flows.fixed.pay.title',
      'admin.flows.fixed.payroll.title',
      'admin.flows.fixed.letters.title',
      'admin.flows.employeeAsks',
    ]) {
      expect([key, markup.includes(adminEn(key))]).toEqual([key, true]);
    }
  });

  it('mounts every workspace on its own tab, not merely in the imports', async () => {
    const tabs: Record<string, readonly string[]> = {
      groups: ['workflow.label.approvalGroups', 'workflow.label.groupMembers'],
      running: [
        'workflow.label.instances',
        'workflow.label.instanceSteps',
        'workflow.label.approvalStatus',
        'workflow.label.branches',
        'workflow.label.awaitingSteps',
      ],
      history: [
        'workflow.label.history',
        'workflow.label.definitions',
        'workflow.label.versions',
        'workflow.label.steps',
      ],
    };
    for (const [tab, headings] of Object.entries(tabs)) {
      empty();
      const markup = renderToStaticMarkup(
        await workflowPage({ searchParams: Promise.resolve({ tab }) }),
      );
      for (const heading of headings) {
        expect([tab, heading, markup.includes(en(heading))]).toEqual([tab, heading, true]);
      }
    }
  });

  /** It changes nothing in Workflow itself: no form posts to the Workflow API from this page. */
  it('sends no Workflow command and has no client directive', async () => {
    empty();
    const markup = renderToStaticMarkup(await workflowPage({})).toLowerCase();

    expect(markup).not.toContain('use client');
    expect(markup).not.toContain('onclick');
    expect(markup).not.toContain('action="/workflow');
  });

  /**
   * The routes this phase deferred, asserted as an absence in what the page renders.
   *
   * There is no navigation component here to enumerate them, which is the point: a page that linked
   * to `/workflow/my-team` would be a page promising a capability that resolves no reporting line.
   */
  it('links to no deferred route', async () => {
    empty();
    const markup = renderToStaticMarkup(await workflowPage({})).toLowerCase();

    for (const route of [
      '/workflow/me',
      '/workflow/my-team',
      '/workflow/groups',
      '/workflow/roles',
      '/workflow/escalations',
      '/workflow/sla',
      '/workflow/analytics',
    ]) {
      expect([route, markup.includes(route)]).toEqual([route, false]);
    }
  });

  /** An empty tenant renders the whole page, and says the service answered. */
  it('renders every section for a tenant with nothing in it', async () => {
    empty();
    const markup = renderToStaticMarkup(
      await workflowPage({ searchParams: Promise.resolve({ tab: 'groups' }) }),
    );

    expect(markup).toContain(en('workflow.notice.empty'));
    expect(markup).not.toContain(en('workflow.notice.failed'));
  });

  /** And a service that will not answer says so rather than rendering an organization of zeroes. */
  it('reports an unreachable service as unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('ECONNREFUSED'))),
    );

    const markup = renderToStaticMarkup(
      await workflowPage({ searchParams: Promise.resolve({ tab: 'groups' }) }),
    );

    expect(markup).toContain(en('workflow.notice.failed'));
  });
});
