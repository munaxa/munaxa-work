/**
 * The things people start most often, for the top bar's **New** menu and the search (6 Dec 2026
 * menu). Each opens the screen that already does it — nothing here writes — and each shows only to
 * somebody holding the permission that screen's form needs, so the menu never offers a form that
 * would refuse them. `navigation.test.ts` checks every href is a real page and every permission is
 * one a module declares.
 */

export interface QuickAction {
  /** Stable key, and the catalogue key's last segment (`admin.new.<key>`). */
  readonly key: string;
  readonly href: string;
  readonly permission: string;
  /** The rail icon it wears. */
  readonly icon: string;
}

export const QUICK_ACTIONS: readonly QuickAction[] = [
  { key: 'hire', href: '/people/hire', permission: 'people.person.manage', icon: 'hiring' },
  {
    key: 'newJob',
    href: '/employment/new',
    permission: 'employment.employment.manage',
    icon: 'employment',
  },
  { key: 'requestLeave', href: '/leave/requests/new', permission: 'leave.request', icon: 'leave' },
  {
    key: 'runPayroll',
    href: '/payroll?view=runs#run-payroll',
    permission: 'payroll.calculate',
    icon: 'payroll',
  },
  {
    key: 'clockInArea',
    href: '/organization?view=sites',
    permission: 'attendance.policy.manage',
    icon: 'pin',
  },
  { key: 'leaveType', href: '/leave/setup', permission: 'leave.policy.manage', icon: 'settings' },
];

/** The actions one person may start. With no grants known, none: a form they may not use helps nobody. */
export const quickActionsFor = (grants: readonly string[] | undefined): readonly QuickAction[] => {
  const held = new Set(grants ?? []);
  return QUICK_ACTIONS.filter((action) => held.has(action.permission));
};
