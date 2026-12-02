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
 * So the frame lists **the screens this portal actually has**, which is a presentation fact it owns.
 * Nine of the registry's thirty-two declared paths have no screen behind them; none of them is
 * listed here, because a navigation item that leads nowhere is worse than one that is missing.
 */

export interface NavigationDestination {
  /** Stable key, and the catalogue key's last segment. */
  readonly key: string;
  readonly href: string;
  /**
   * The Work permissions that open the screen: the one its module's own navigation entry declares
   * (any one of them, for a screen that gathers several modules). A person holding none would only
   * be refused, so the menu leaves the item out (H-3).
   */
  readonly permissions: readonly string[];
}

export interface NavigationSection {
  readonly key: string;
  readonly destinations: readonly NavigationDestination[];
}

/**
 * The permission each screen's main read requires, copied from each module's `NavigationEntry`
 * (`packages/modules/<module>/src/application/<module>-module.ts`). `navigation.test.ts` checks the
 * two lists agree, so a renamed permission cannot silently hide a screen from everybody.
 */
export const SCREEN_PERMISSIONS: Readonly<Record<string, string | readonly string[]>> = {
  people: 'people.person.read',
  employment: 'employment.employment.read',
  organization: 'organization.hierarchy.read',
  recruitment: 'recruitment.requisition.read',
  onboarding: 'onboarding.read',
  approvals: 'workflow.approval.read-own',
  attendance: 'attendance.read',
  // The company doctor opens Leave for their own queue and nothing else (2 Dec 2026).
  leave: ['leave.read', 'leave.approve-medical'],
  compensation: 'compensation.read',
  payroll: 'payroll.read',
  assets: 'assets.asset.read',
  performance: 'performance.cycle.read',
  career: 'career.path.read',
  learning: 'learning.catalogue.read',
  documents: 'document.read',
  letters: 'letter.read',
  workflow: 'workflow.definition.read',
  audit: ['people.identifier.read-value', 'compensation.read', 'leave.read', 'document.read'],
  // Who may do what: Identity's roles, given and taken by a member administrator (#67).
  access: 'identity.membership.manage',
};

const destination = (key: string): NavigationDestination => ({
  key,
  href: `/${key}`,
  permissions: [SCREEN_PERMISSIONS[key] ?? key].flat(),
});

/**
 * The groups of the 2026-11-30 redesign (owner-approved): the reader's own work first, then People,
 * Time and pay, Growth and Company — the words an HR team uses, not the module names.
 */
export const NAVIGATION: readonly NavigationSection[] = [
  {
    // Untitled in the rail, beside Home: the only destination whose content is addressed to the
    // reader personally, and a queue somebody has to go looking for is not work.
    key: 'start',
    destinations: [destination('approvals')],
  },
  {
    key: 'people',
    destinations: [
      destination('people'),
      destination('employment'),
      destination('organization'),
      destination('recruitment'),
      destination('onboarding'),
    ],
  },
  {
    key: 'timeAndPay',
    destinations: [
      destination('attendance'),
      destination('leave'),
      destination('payroll'),
      destination('compensation'),
    ],
  },
  {
    key: 'growth',
    destinations: [destination('performance'), destination('career'), destination('learning')],
  },
  {
    key: 'company',
    // `workflow` is the *configuration* of approval processes — definitions, versions, groups,
    // routing. The approvals somebody is being asked to answer are `approvals`, at the top.
    destinations: [
      destination('documents'),
      destination('letters'),
      destination('assets'),
      destination('workflow'),
      // Who read what and who changed what (M-8). Each section is behind its own module's
      // permission, so the item shows for anybody who can read at least one of them.
      destination('audit'),
      destination('access'),
    ],
  },
];

/** The group shown without a heading, at the top of the rail beside Home. */
export const UNTITLED_GROUP = 'start';

/**
 * The menu one person sees: every section with the destinations they can open, and no empty
 * section. With no grants known (signed out, or the API did not answer) the full menu is shown,
 * because each screen then explains its own state, which is more useful than an empty sidebar.
 */
export const navigationFor = (grants: readonly string[] | undefined): NavigationSection[] => {
  if (grants === undefined) return [...NAVIGATION];
  const held = new Set(grants);
  return NAVIGATION.map((section) => ({
    key: section.key,
    destinations: section.destinations.filter((entry) =>
      entry.permissions.some((permission) => held.has(permission)),
    ),
  })).filter((section) => section.destinations.length > 0);
};

/** Every destination, flattened — what a "which screen am I on" check reads. */
export const DESTINATIONS: readonly NavigationDestination[] = NAVIGATION.flatMap(
  (section) => section.destinations,
);

/**
 * Whether a destination is the one being shown.
 *
 * A prefix match, so `/employment/0190…` — an employee record — keeps *Employment* marked as the
 * current page. An exact match would leave a detail page with no current item at all, which reads
 * as having navigated out of the application.
 */
export const isCurrent = (destination: NavigationDestination, pathname: string): boolean =>
  pathname === destination.href || pathname.startsWith(`${destination.href}/`);
