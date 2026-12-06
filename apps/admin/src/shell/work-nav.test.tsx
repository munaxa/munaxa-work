import { renderToStaticMarkup } from 'react-dom/server';
import { AppShellProvider } from '@munaxa/ui';
import { describe, expect, it } from 'vitest';

import { translator } from './locale';
import { railGroupsFor } from './workspace-shell';
import { WorkNav } from './work-nav';

/**
 * The 6 Dec 2026 rail, drawn as the server sends it: folders, the screens inside them, the gear on
 * a set-up screen and the counts. What happens on a click (opening a folder, remembering it, the
 * collapsed rail's side list) is the browser's and is exercised in the browser.
 */

const LABELS = { navigation: 'Main', open: 'Show or hide', setup: 'Setup' };

const draw = (
  pathname: string,
  options: {
    readonly view?: string;
    readonly grants?: readonly string[];
    readonly language?: 'en' | 'ar';
  } = {},
): string => {
  const language = options.language ?? 'en';
  const groups = railGroupsFor(translator(language), { pathname, view: options.view }, language, {
    ...(options.grants === undefined ? {} : { grants: options.grants }),
    counts: { approvals: 4, attendance: 6, leave: 3 },
  });
  return renderToStaticMarkup(
    <AppShellProvider>
      <WorkNav groups={groups} labels={LABELS} collapsed={false} />
    </AppShellProvider>,
  );
};

describe('the rail', () => {
  it('opens the folder holding the current screen and marks that screen', () => {
    const markup = draw('/attendance/work-sites');

    expect(markup).toContain('href="/attendance/work-sites?lang=en" aria-current="page"');
    expect(markup).toContain('aria-expanded="true"');
    expect(markup).toContain('Clock-in areas');
    expect(markup).toContain('Shifts and rota');
  });

  it('keeps a closed folder’s screens in the page, hidden until it is opened', () => {
    const markup = draw('/approvals');

    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toMatch(/<ul id="[^"]+" hidden=""/u);
  });

  it('marks a set-up screen with a gear a screen reader can name', () => {
    const markup = draw('/leave/setup');

    expect(markup).toContain('work-rail-gear');
    expect(markup).toContain('<span class="sr-only">Setup</span>');
  });

  it('shows the server’s counts beside the items they belong to', () => {
    const markup = draw('/');

    expect(markup).toMatch(/Approvals<\/span><span class="work-rail-count[^"]*">4<\/span>/u);
    expect(markup).toMatch(/Attendance<\/span><span class="work-rail-count[^"]*">6<\/span>/u);
  });

  it('marks the view the address names, not the page’s first view', () => {
    const markup = draw('/attendance', { view: 'days' });

    expect(markup).toContain('href="/attendance?view=days&amp;lang=en" aria-current="page"');
    expect(markup).not.toContain('href="/attendance?lang=en" aria-current="page"');
  });

  it('draws only what the person may open', () => {
    const markup = draw('/', { grants: ['payroll.read'] });

    expect(markup).toContain('Pay runs');
    expect(markup).not.toContain('Pay setup');
    expect(markup).not.toContain('Clock-in areas');
  });

  it('speaks Arabic in Arabic', () => {
    const markup = draw('/attendance/work-sites', { language: 'ar' });

    expect(markup).toContain('مناطق تسجيل الحضور');
    expect(markup).toContain('href="/attendance/work-sites?lang=ar"');
  });
});
