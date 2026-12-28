/**
 * Which screens this portal has, and how they are grouped.
 *
 * **Why this is not read from the module registry.** Every module declares a `NavigationEntry` with
 * a path, a permission and an order, and `ModuleRegistry.describe()` sorts them into one list. That
 * list is the right long-term source and it is deliberately not used here, for two reasons that are
 * facts about this deployment rather than preferences:
 *
 * 1. **Nothing publishes it.** No route exposes the registry, so a portal could not read it without
 *    the API growing an endpoint for the purpose — speculative architecture for a consumer that
 *    does not yet exist in the shape it will finally take.
 * 2. **The grants arrive another way.** The signed-in person's Work permissions are read from
 *    `GET /session/me`, and the menu leaves out any screen whose permission they do not hold
 *    (`navigationFor`). The permission each screen needs is listed below and checked against the
 *    modules' own declarations by a test, so the two cannot drift apart unnoticed.
 *
 * **The 6 Dec 2026 menu (owner-approved).** The screens are grouped by the task an HR team is doing
 * — People, Time and attendance, Pay, Growth, Company — and the set-up and company-wide
 * administration sit in a Settings group at the foot of the rail. Screens that used to open only
 * from a button or a tab inside another page (clock-in areas, leave set-up, claims, the attendance
 * views, company set-up) are menu items of their own, one click away, under the screen they belong
 * to. A destination with `children` is a folder: the rail opens it to show them, its own link goes
 * to its first child, and it is the current item whenever one of them is.
 */

import { REPORT_PERMISSIONS } from '../reports/catalogue';

export interface NavigationDestination {
  /** Stable key, and the catalogue key's last segment (`admin.nav.<key>`). */
  readonly key: string;
  /** Where it goes. A child may add `?view=` (a view of its page) or `#id` (a section of it). */
  readonly href: string;
  /**
   * The Work permissions that open the screen, any one of them. A person holding none would only
   * be refused, so the menu leaves the item out (H-3). A folder's are its children's together.
   */
  readonly permissions: readonly string[];
  /** The catalogue key of its name, when it is not `admin.nav.<key>`. */
  readonly label?: string;
  /** Configuration rather than daily work: the rail marks it with a small gear. */
  readonly setup?: boolean;
  /**
   * Other addresses that are this screen too, so the menu marks it there (owner, 17 Dec 2026: all
   * setup lives under Settings, and its pages keep Settings marked and lead back to it).
   */
  readonly also?: readonly string[];
  /** The count shown beside it, when the person can read the figure behind it. */
  readonly badge?: BadgeKey;
  readonly children?: readonly NavigationDestination[];
}

export interface NavigationSection {
  readonly key: string;
  readonly destinations: readonly NavigationDestination[];
}

/** The three figures the rail shows: decisions waiting, attendance to fix, leave to answer. */
export type BadgeKey = 'approvals' | 'attendance' | 'leave';

/**
 * The permission each screen's main read requires, copied from each module's `NavigationEntry`
 * (`packages/modules/<module>/src/application/<module>-module.ts`), or from the write the screen
 * exists for. `navigation.test.ts` checks every one is a permission a module declares, so a renamed
 * permission cannot silently hide a screen from everybody.
 */
export const SCREEN_PERMISSIONS: Readonly<Record<string, string | readonly string[]>> = {
  approvals: 'workflow.approval.read-own',
  people: 'people.person.read',
  employment: 'employment.employment.read',
  // Settings > Staff grades (owner, 28 Dec 2026): the company's own A, B, C.
  grades: 'employment.employment.read',
  organization: 'organization.hierarchy.read',
  recruitment: 'recruitment.requisition.read',
  onboarding: 'onboarding.read',
  attendance: 'attendance.read',
  attendanceDays: 'attendance.read',
  attendanceCorrections: 'attendance.read',
  attendanceRota: 'attendance.read',
  workSites: 'attendance.policy.manage',
  // Owner test 20 Dec 2026: fingerprint devices are setup, under Settings.
  fingerprintDevices: 'attendance.policy.manage',
  // The company doctor opens Leave for their own queue and nothing else (2 Dec 2026).
  leave: ['leave.read', 'leave.approve-medical'],
  leaveBalances: 'leave.read',
  // Owner, 10 Dec 2026: expense claims under Pay; overtime and work from home under Attendance.
  expenseClaims: ['leave.read', 'leave.policy.manage'],
  leaveSetup: ['leave.policy.manage', 'leave.policy.publish', 'leave.entitlement.manage'],
  leaveSettings: ['leave.policy.manage', 'leave.policy.publish', 'leave.entitlement.manage'],
  claimTypes: 'leave.policy.manage',
  letterTypes: 'letter.template.read',
  assetKinds: 'assets.category.read',
  payroll: 'payroll.read',
  payRuns: 'payroll.read',
  payPeriods: 'payroll.read',
  paySetup: 'payroll.manage',
  compensation: 'compensation.read',
  documents: 'document.read',
  // Owner test 20 Dec 2026: kinds of document are setup, under Settings.
  documentKinds: 'document.type.manage',
  letters: 'letter.read',
  assets: 'assets.asset.read',
  loans: 'loans.loan.read',
  // Owner, 8 Dec 2026: HR writes announcements for the app and the employee website.
  announcements: 'announcements.announcement.manage',
  // Settings > Company structure (owner, 13 Dec 2026): the org chart and its list pages, read by
  // anybody who may read the structure, changed by the holders of each manage permission.
  organizationSetup: [
    'organization.hierarchy.read',
    'organization.tenant-settings.manage',
    'organization.unit-type.manage',
    'organization.unit.manage',
    'organization.legal-entity.manage',
    'organization.position.manage',
    'organization.calendar.manage',
    // Owner, 14 Dec 2026: Work sites (clock-in areas) moved here from Attendance.
    'attendance.policy.manage',
  ],
  // Settings > Approval workflows (owner, 13 Dec 2026): every approval and its steps, with
  // approvers' stand-ins as a tab, so whoever keeps either sees the page.
  workflow: ['workflow.definition.read', 'leave.policy.publish', 'identity.approval-cover.manage'],
  // Who may do what: Identity's roles, given and taken by a member administrator (#67).
  access: 'identity.membership.manage',
  // Settings > Sign-in and passkeys (Identity ADR-0018, owner 14 Dec 2026): the company's rule
  // for passwords once people have a passkey, set by the member administrator.
  signIn: 'identity.membership.manage',
  // Who read what and who changed what (M-8). Each section is behind its own module's permission,
  // so the item shows for anybody who can read at least one of them.
  audit: ['people.identifier.read-value', 'compensation.read', 'leave.read', 'document.read'],
  // The Excel reports (owner ask, 7 Dec 2026): each needs its module's export permission, so the
  // item shows for anybody who may download at least one of them.
  reports: REPORT_PERMISSIONS,
};

const permissionsOf = (key: string): readonly string[] => [SCREEN_PERMISSIONS[key] ?? key].flat();

const screen = (
  key: string,
  href = `/${key}`,
  extra: Partial<Omit<NavigationDestination, 'key' | 'href' | 'permissions'>> = {},
): NavigationDestination => ({ key, href, permissions: permissionsOf(key), ...extra });

/** The first screen of a folder: the folder's own page, under the name of the part it shows. */
const firstOf = (
  key: string,
  label: string,
  extra: Partial<Omit<NavigationDestination, 'key' | 'href' | 'permissions'>> = {},
): NavigationDestination => screen(key, `/${key}`, { label: `admin.nav.${label}`, ...extra });

/** A folder: goes to its first child, opens for any of them. */
const folder = (
  key: string,
  children: readonly NavigationDestination[],
  more: { readonly badge?: BadgeKey; readonly label?: string } = {},
): NavigationDestination => ({
  key,
  href: children[0]?.href ?? `/${key}`,
  permissions: [...new Set(children.flatMap((child) => child.permissions))],
  children,
  ...more,
});

export const NAVIGATION: readonly NavigationSection[] = [
  {
    // Untitled in the rail, beside Home: the only destination whose content is addressed to the
    // reader personally, and a queue somebody has to go looking for is not work.
    key: 'start',
    destinations: [screen('approvals', '/approvals', { badge: 'approvals' })],
  },
  {
    key: 'people',
    destinations: [
      folder('employees', [firstOf('people', 'peopleAll'), screen('employment')]),
      // Owner test 10 Dec 2026: "Organization" here repeated Settings > Company structure. The
      // chart is opened from that page (and still found by search).
      folder('hiring', [screen('recruitment'), screen('onboarding')]),
    ],
  },
  {
    key: 'time',
    destinations: [
      // Owner test 9 Dec: one Attendance entry. Its parts (exceptions, days, corrections, shifts
      // and rota, clock-in areas) are coloured buttons on the page itself, not repeated here.
      screen('attendance', '/attendance', { badge: 'attendance' }),
      // Owner, 13 Dec 2026: one Leave entry; its Requests, Balances and Waiting list are tabs on
      // the page, and leave types, policies and leave setup are Settings › Leave.
      screen('leave', '/leave', { badge: 'leave' }),
    ],
  },
  {
    key: 'pay',
    destinations: [
      // Owner pick 9 Dec 2026: one Payroll entry, like Attendance. Its parts (pay runs, pay periods,
      // pay setup, loans, reports) are coloured buttons on the page, below its Overview.
      screen('payroll', '/payroll'),
      screen('compensation'),
      // Owner, 8 Dec 2026: HR records loans and advances; payroll deducts them.
      screen('loans'),
      screen('expenseClaims', '/payroll/expenses'),
    ],
  },
  // Growth (performance, career, learning) left the menu (owner, 10 Dec 2026: "remove growth"):
  // its pages and data stay, and nothing links to them from the menu.
  {
    key: 'company',
    destinations: [
      screen('reports'),
      screen('documents'),
      screen('letters'),
      screen('announcements'),
      screen('assets'),
    ],
  },
  {
    // At the foot of the rail: how the company is set up and who may do what. `workflow` is the
    // *configuration* of approval processes; the approvals somebody answers are at the top.
    key: 'settings',
    destinations: [
      screen('organizationSetup', '/organization'),
      screen('grades', '/grades', { setup: true }),
      screen('workflow'),
      // Owner, 13 Dec 2026: the setup of Leave, Pay and claims lives under Settings, each with a
      // shortcut button on its own page.
      // One page since 20 Dec 2026; the old tab addresses still light it up.
      screen('leaveSettings', '/leave/setup', {
        setup: true,
        also: ['/leave?view=types', '/leave?view=policies'],
      }),
      screen('paySetup', '/payroll?view=setup', {
        setup: true,
        also: ['/compensation?view=setup'],
      }),
      screen('claimTypes', '/payroll/expenses?view=types', { setup: true }),
      screen('letterTypes', '/letters?view=types', { setup: true, also: ['/letters/new'] }),
      screen('assetKinds', '/assets?view=kinds', { setup: true }),
      screen('fingerprintDevices', '/attendance?view=devices', { setup: true }),
      screen('documentKinds', '/documents?view=kinds', { setup: true }),
      screen('access'),
      screen('signIn', '/sign-in'),
      screen('audit'),
    ],
  },
];

/** The group shown without a heading, at the top of the rail beside Home. */
export const UNTITLED_GROUP = 'start';

const allowed = (
  entry: NavigationDestination,
  held: ReadonlySet<string>,
): NavigationDestination | undefined => {
  if (entry.children === undefined) {
    return entry.permissions.some((permission) => held.has(permission)) ? entry : undefined;
  }
  const children = entry.children.flatMap((child) => allowed(child, held) ?? []);
  const first = children[0];
  if (first === undefined) return undefined;
  return { ...entry, href: first.href, children };
};

/**
 * The menu one person sees: every section with the destinations they can open, and no empty
 * section or folder. With no grants known (signed out, or the API did not answer) the full menu is
 * shown, because each screen then explains its own state, which is more useful than an empty rail.
 */
export const navigationFor = (grants: readonly string[] | undefined): NavigationSection[] => {
  if (grants === undefined) return [...NAVIGATION];
  const held = new Set(grants);
  return NAVIGATION.map((section) => ({
    key: section.key,
    destinations: section.destinations.flatMap((entry) => allowed(entry, held) ?? []),
  })).filter((section) => section.destinations.length > 0);
};

/**
 * Screens that are reached from buttons on another page rather than from the rail, still found by
 * search and still marked as where the reader is (Attendance's parts, owner test 9 Dec).
 */
export const PAGE_BUTTONS: readonly NavigationDestination[] = [
  screen('organization'),
  screen('attendanceDays', '/attendance?view=days'),
  screen('attendanceCorrections', '/attendance?view=corrections'),
  screen('attendanceRota', '/attendance?view=setup'),
  screen('workSites', '/organization?view=sites', { setup: true }),
  screen('payRuns', '/payroll?view=runs'),
  screen('payPeriods', '/payroll?view=periods'),
  screen('leaveBalances', '/leave/balances'),
  screen('leaveSetup', '/leave/setup', { setup: true }),
];

/** Every screen a link can open, folders' children included and folders themselves left out. */
export const DESTINATIONS: readonly NavigationDestination[] = [
  ...NAVIGATION.flatMap((section) =>
    section.destinations.flatMap((entry) => entry.children ?? [entry]),
  ),
  ...PAGE_BUTTONS,
];

/** The path of an href, without its `?view=` or `#section`. */
export const pathOf = (href: string): string => href.split(/[?#]/u)[0] ?? href;

const viewOf = (href: string): string | undefined =>
  new URLSearchParams(href.split('?')[1]?.split('#')[0] ?? '').get('view') ?? undefined;

const hashOf = (href: string): string | undefined => href.split('#')[1];

const underPath = (path: string, pathname: string): boolean =>
  pathname === path || pathname.startsWith(`${path}/`);

/**
 * Whether a destination is the one being shown, by its path alone.
 *
 * A prefix match, so `/employment/0190…` — an employee record — keeps *Employment* marked as the
 * current page. An exact match would leave a detail page with no current item at all, which reads
 * as having navigated out of the application. A folder is current when any child is.
 */
export const isCurrent = (destination: NavigationDestination, pathname: string): boolean =>
  destination.children === undefined
    ? underPath(pathOf(destination.href), pathname)
    : destination.children.some((child) => isCurrent(child, pathname));

/** Where the reader is: the path, and the view and section the address names. */
export interface Location {
  readonly pathname: string;
  readonly view?: string | undefined;
  readonly hash?: string | undefined;
}

/**
 * How well a screen matches the address: the longest path wins, a matching view or section adds to
 * it, and one that names a *different* view or section is not a match at all. So `/attendance/
 * work-sites` is Clock-in areas rather than Attendance, and `/attendance?view=days` is Days.
 */
const scoreAt = (href: string, where: Location): number => {
  const path = pathOf(href);
  if (!underPath(path, where.pathname)) return -1;
  const view = viewOf(href);
  const hash = hashOf(href);
  if (view !== undefined && view !== where.view) return -1;
  if (hash !== undefined && hash !== where.hash) return -1;
  return path.length * 4 + (view === undefined ? 0 : 2) + (hash === undefined ? 0 : 1);
};

const scoreOf = (entry: NavigationDestination, where: Location): number =>
  Math.max(scoreAt(entry.href, where), ...(entry.also ?? []).map((href) => scoreAt(href, where)));

/** The catalogue key of a destination's name. */
export const labelOf = (entry: NavigationDestination): string =>
  entry.label ?? `admin.nav.${entry.key}`;

/** The key of the one screen to mark as current, if any is. */
export const currentKey = (
  sections: readonly NavigationSection[],
  where: Location,
): string | undefined => {
  let best: { readonly key: string; readonly score: number } | undefined;
  for (const entry of sections.flatMap((section) =>
    section.destinations.flatMap((each) => each.children ?? [each]),
  )) {
    const score = scoreOf(entry, where);
    if (score >= 0 && (best === undefined || score > best.score)) best = { key: entry.key, score };
  }
  return best?.key;
};

/** The folder holding a screen, if it sits in one. */
export const folderOf = (
  sections: readonly NavigationSection[],
  key: string | undefined,
): NavigationDestination | undefined =>
  key === undefined
    ? undefined
    : sections
        .flatMap((section) => section.destinations)
        .find((entry) => entry.children?.some((child) => child.key === key));

/** Every destination's catalogue key, folders included, by its key: what the search reads. */
export const LABEL_KEYS: Readonly<Record<string, string>> = Object.fromEntries(
  NAVIGATION.flatMap((section) =>
    section.destinations.flatMap((entry) => [entry, ...(entry.children ?? [])]),
  ).map((entry) => [entry.key, labelOf(entry)]),
);

/** An href in a language: `?lang=` joins any `?view=` and goes before any `#section`. */
export const hrefIn = (href: string, language: string): string => {
  const [beforeHash, hash] = href.split('#');
  const base = beforeHash ?? '';
  return `${base}${base.includes('?') ? '&' : '?'}lang=${language}${hash === undefined ? '' : `#${hash}`}`;
};

/** The icon a menu group wears (10 Dec 2026 menu): the menu icon of the screen it stands for. */
export const GROUP_ICON: Readonly<Record<string, string>> = {
  start: 'approvals',
  people: 'people',
  time: 'attendance',
  pay: 'payroll',
  company: 'documents',
  settings: 'settings',
};
