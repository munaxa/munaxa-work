import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AlertsBell, alertsOf } from './alerts-bell';
import { translator } from './locale';

/** The admin bell (owner pick, 10 Dec 2026): the menu's own counts, nothing read of its own. */

describe('the admin alerts bell', () => {
  it('lists only what is waiting, in the menu order, and leaves out what was not answered', () => {
    expect(alertsOf({ approvals: 2, attendance: 0, leave: 3 })).toEqual([
      { key: 'approvals', count: 2 },
      { key: 'leave', count: 3 },
    ]);
    expect(alertsOf(undefined)).toEqual([]);
  });

  it('links each line to its screen in the reader language and marks the bell', () => {
    const markup = renderToStaticMarkup(
      <AlertsBell t={translator('ar')} language="ar" counts={{ attendance: 4 }} />,
    );
    expect(markup).toContain('href="/attendance?view=exceptions&amp;lang=ar"');
    expect(markup).toContain('work-dot');
    expect(markup).toContain('>4<');
  });

  it('says nothing is waiting when nothing is', () => {
    const markup = renderToStaticMarkup(
      <AlertsBell t={translator('en')} language="en" counts={{ approvals: 0 }} />,
    );
    expect(markup).toContain('Nothing is waiting for you.');
    expect(markup).not.toContain('work-dot');
  });
});
