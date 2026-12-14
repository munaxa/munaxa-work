import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  DESTINATIONS,
  NAVIGATION,
  SCREEN_PERMISSIONS,
  UNTITLED_GROUP,
  currentKey,
  folderOf,
  hrefIn,
  isCurrent,
  labelOf,
  navigationFor,
  pathOf,
} from './navigation';
import { QUICK_ACTIONS, quickActionsFor } from './quick-actions';
import { LANGUAGES, directionOf, otherThan, translator } from './locale';

/**
 * The navigation map, checked against the filesystem rather than against a description of it.
 *
 * A navigation item that leads nowhere is worse than one that is missing: the first is a promise
 * the product breaks on the click, the second is a screen somebody has not written yet. Before this
 * frame existed the portal had the opposite problem — fifteen screens and no way to reach any of
 * them — and the way to avoid trading one for the other is to assert that the two agree.
 */

/**
 * A route's page, directly under its folder or inside a route group such as `(register)`. A group
 * changes no address; it scopes a `loading.tsx` to the pages that may use one.
 */
const pageExists = (href: string): boolean => {
  const folder = `src/app${href}`;
  if (existsSync(`${folder}/page.tsx`)) return true;
  if (!existsSync(folder)) return false;
  return readdirSync(folder).some(
    (entry) => entry.startsWith('(') && existsSync(`${folder}/${entry}/page.tsx`),
  );
};

describe('the navigation map', () => {
  it('names a real page for every destination', () => {
    for (const destination of DESTINATIONS) {
      expect([destination.key, pageExists(pathOf(destination.href))]).toEqual([
        destination.key,
        true,
      ]);
    }
    for (const action of QUICK_ACTIONS) {
      expect([action.key, pageExists(pathOf(action.href))]).toEqual([action.key, true]);
    }
  });

  /**
   * The two destinations this portal deliberately keeps apart.
   *
   * `approvals` is what somebody is being asked to answer; `workflow` is how a tenant configures
   * approval routing. They were one screen — the queues were the last two sections of the
   * configuration page — and an approval somebody has to find at the bottom of a settings screen is
   * not work.
   */
  it('separates the approvals a person answers from the workflow they are routed by', () => {
    const keys = DESTINATIONS.map((destination) => destination.key);

    expect(keys).toContain('approvals');
    expect(keys).toContain('workflow');

    for (const language of LANGUAGES) {
      const t = translator(language);

      expect(t('admin.nav.approvals')).not.toBe(t('admin.nav.workflow'));
    }
  });

  /**
   * The 6 Dec 2026 menu's grouping: the reader's own queue first, the HR groups by task, and the
   * company's set-up at the foot of the rail.
   */
  it('groups the menu as the approved menu does', () => {
    expect(NAVIGATION.map((section) => section.key)).toEqual([
      UNTITLED_GROUP,
      'people',
      'time',
      'pay',
      'company',
      'settings',
    ]);
    expect(NAVIGATION[0]?.destinations.map((entry) => entry.key)).toEqual(['approvals']);
  });

  /** The screens that used to open only from a tab or a button inside another page. */
  it('puts every once-buried screen in the menu', () => {
    const hrefs = DESTINATIONS.map((destination) => destination.href);

    for (const href of [
      '/attendance?view=days',
      '/attendance?view=corrections',
      '/attendance?view=setup',
      '/organization?view=sites',
      '/leave/setup',
      '/payroll/expenses',
      '/organization',
    ])
      expect([href, hrefs.includes(href)]).toEqual([href, true]);
  });

  it('uses each key once, folders included, and starts every href at the root', () => {
    const keys = NAVIGATION.flatMap((section) =>
      section.destinations.flatMap((entry) => [entry, ...(entry.children ?? [])]),
    ).map((entry) => entry.key);

    expect(new Set(keys).size).toBe(keys.length);
    for (const destination of DESTINATIONS) expect(destination.href.startsWith('/')).toBe(true);
  });

  it('translates every group and every destination in both languages', () => {
    for (const language of LANGUAGES) {
      const t = translator(language);

      for (const section of NAVIGATION) {
        const title = t(`admin.group.${section.key}`);

        expect([language, section.key, title]).not.toEqual([
          language,
          section.key,
          `admin.group.${section.key}`,
        ]);
      }
      const everything = NAVIGATION.flatMap((section) =>
        section.destinations.flatMap((entry) => [entry, ...(entry.children ?? [])]),
      );
      for (const destination of everything) {
        const label = t(labelOf(destination));

        expect([language, destination.key, label]).not.toEqual([
          language,
          destination.key,
          labelOf(destination),
        ]);
      }
      for (const action of QUICK_ACTIONS) {
        for (const key of [`admin.new.${action.key}`, `admin.new.${action.key}Hint`])
          expect([language, key, t(key) === key]).toEqual([language, key, false]);
      }
    }
  });

  /**
   * A detail page keeps its section marked as the current one.
   *
   * An exact match would leave `/employment/0190…` — the employee record — with no current item at
   * all, which reads as having navigated out of the application. A prefix match must still not
   * match a *sibling* whose path merely starts with the same letters.
   */
  it('marks the section a detail page belongs to, and only that section', () => {
    const employment = DESTINATIONS.find((entry) => entry.key === 'employment');
    const leave = DESTINATIONS.find((entry) => entry.key === 'leave');

    expect(employment).toBeDefined();
    expect(leave).toBeDefined();
    if (employment === undefined || leave === undefined) return;

    expect(isCurrent(employment, '/employment')).toBe(true);
    expect(isCurrent(employment, '/employment/01900000-0000-7000-8000-00000000e001')).toBe(true);
    expect(isCurrent(leave, '/employment/01900000-0000-7000-8000-00000000e001')).toBe(false);
    expect(isCurrent(employment, '/employments')).toBe(false);
    expect(isCurrent(employment, '/')).toBe(false);
  });
});

describe('the portal chrome', () => {
  it('binds direction to language, in both directions', () => {
    expect(directionOf('en')).toBe('ltr');
    expect(directionOf('ar')).toBe('rtl');
  });

  it('offers exactly the other language', () => {
    expect(otherThan('en')).toBe('ar');
    expect(otherThan('ar')).toBe('en');
  });

  it('returns the key itself when a catalogue is missing one, rather than an empty label', () => {
    expect(translator('en')('admin.nav.thereIsNoSuchScreen')).toBe('admin.nav.thereIsNoSuchScreen');
  });
});

/**
 * Every permission the menu hides a screen behind is one a module actually declares.
 *
 * Read from the modules' permission files on disk rather than imported, because the portal may not
 * depend on module internals. A misspelt permission here would hide a screen from everybody.
 */
describe('the permission behind each screen', () => {
  const modules = '../../packages/modules';
  const declared = new Set(
    readdirSync(modules).flatMap((module) => {
      const folder = `${modules}/${module}/src/application`;
      if (!existsSync(folder)) return [];
      return readdirSync(folder)
        .filter((file) => file.endsWith('-permissions.ts'))
        .flatMap((file) =>
          [...readFileSync(`${folder}/${file}`, 'utf8').matchAll(/:\s*'([a-z0-9.-]+)'/g)].map(
            (match) => match[1] ?? '',
          ),
        );
    }),
  );

  it('is declared by a module, for every destination', () => {
    for (const destination of DESTINATIONS) {
      expect(destination.permissions.length).toBeGreaterThan(0);
      for (const permission of destination.permissions)
        expect([destination.key, permission, declared.has(permission)]).toEqual([
          destination.key,
          permission,
          true,
        ]);
    }
    expect(Object.keys(SCREEN_PERMISSIONS).sort()).toEqual(
      DESTINATIONS.map((entry) => entry.key).sort(),
    );
  });

  it('hides what the person cannot open, and drops a section or folder left empty', () => {
    const menu = navigationFor(['leave.read', 'workflow.approval.read-own']);

    expect(menu.map((section) => section.key)).toEqual(['start', 'time', 'pay', 'settings']);
    expect(menu[0]?.destinations.map((entry) => entry.key)).toEqual(['approvals']);
    // One Leave entry (owner, 13 Dec 2026): its tabs are on the page.
    expect(menu[1]?.destinations.map((entry) => entry.key)).toEqual(['leave']);
    // Expense claims moved under Pay (owner, 10 Dec 2026).
    expect(menu[2]?.destinations.map((entry) => entry.key)).toEqual(['expenseClaims']);
    expect(menu[3]?.destinations.map((entry) => entry.key)).toEqual(['audit']);
  });

  it('sends a folder to the first screen inside it that the person may open', () => {
    const menu = navigationFor(['employment.employment.read']);
    const employees = menu[0]?.destinations[0];

    expect(employees?.key).toBe('employees');
    expect(employees?.href).toBe('/employment');
    expect(employees?.children?.map((entry) => entry.key)).toEqual(['employment']);
  });

  it('puts the setup of Leave, Pay and claims under Settings (owner, 13 Dec 2026)', () => {
    const menu = navigationFor([
      'leave.policy.manage',
      'payroll.manage',
      'letter.template.read',
      'assets.category.read',
    ]);
    const settings = menu.find((section) => section.key === 'settings');

    expect(settings?.destinations.map((entry) => entry.key)).toEqual(
      expect.arrayContaining([
        'leaveSettings',
        'paySetup',
        'claimTypes',
        'letterTypes',
        'assetKinds',
      ]),
    );
  });

  it('shows Attendance once: its parts are buttons on the page (owner test 9 Dec)', () => {
    const time = NAVIGATION.find((section) => section.key === 'time');
    const attendance = time?.destinations.find((entry) => entry.key === 'attendance');

    expect(attendance?.children).toBeUndefined();
    expect(attendance?.href).toBe('/attendance');
  });

  it('offers a New action only to somebody holding the permission its form needs', () => {
    expect(quickActionsFor(undefined)).toEqual([]);
    expect(quickActionsFor(['leave.request']).map((action) => action.key)).toEqual([
      'requestLeave',
    ]);
    for (const action of QUICK_ACTIONS)
      expect([action.key, declared.has(action.permission)]).toEqual([action.key, true]);
  });

  it('shows nothing to somebody who holds no Work permission', () => {
    expect(navigationFor([])).toEqual([]);
  });

  it('shows the whole menu when the grants are not known, so each screen explains itself', () => {
    expect(navigationFor(undefined)).toEqual(NAVIGATION);
  });
});

describe('the current screen', () => {
  const current = (pathname: string, view?: string, hash?: string): string | undefined =>
    currentKey(NAVIGATION, { pathname, view, hash });

  it('marks the most specific screen: a sub-page over its parent, a view over the default', () => {
    expect(current('/attendance')).toBe('attendance');
    // Attendance's parts are buttons on its page, so the rail keeps Attendance marked in all of them.
    expect(current('/attendance', 'days')).toBe('attendance');
    expect(current('/attendance/days/0190/2026-12-06')).toBe('attendance');
    // Company structure is the org chart page with its own menu (owner, 13 Dec 2026).
    expect(current('/organization')).toBe('organizationSetup');
    // Work sites moved here from Attendance (owner, 14 Dec 2026).
    expect(current('/organization', 'sites')).toBe('organizationSetup');
    expect(current('/organization/setup')).toBe('organizationSetup');
    expect(current('/payroll/expenses')).toBe('expenseClaims');
    expect(current('/leave/requests/0190')).toBe('leave');
    expect(current('/leave/balances')).toBe('leave');
    expect(current('/leave', 'types')).toBe('leaveSettings');
    // Pay setup is Settings › Pay (owner, 13 Dec 2026); the other parts are tabs on Payroll.
    expect(current('/payroll', 'setup')).toBe('paySetup');
    expect(current('/payroll', 'runs')).toBe('payroll');
    expect(current('/payroll')).toBe('payroll');
    expect(current('/')).toBeUndefined();
  });

  it('names the folder a screen sits in', () => {
    expect(folderOf(NAVIGATION, 'employment')?.key).toBe('employees');
    expect(folderOf(NAVIGATION, 'approvals')).toBeUndefined();
  });

  it('keeps a folder current while any screen inside it is', () => {
    const leave = NAVIGATION.flatMap((section) => section.destinations).find(
      (entry) => entry.key === 'employees',
    );

    expect(leave).toBeDefined();
    if (leave === undefined) return;
    expect(isCurrent(leave, '/employment')).toBe(true);
    expect(isCurrent(leave, '/attendance')).toBe(false);
  });

  it('adds the language to an address without losing its view or its section', () => {
    expect(hrefIn('/leave', 'ar')).toBe('/leave?lang=ar');
    expect(hrefIn('/attendance?view=days', 'ar')).toBe('/attendance?view=days&lang=ar');
    expect(hrefIn('/payroll#pay-setup', 'en')).toBe('/payroll?lang=en#pay-setup');
  });
});
