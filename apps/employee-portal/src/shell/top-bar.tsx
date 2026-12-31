import type { ReactNode } from 'react';

import { initialsOf } from './initials';
import { BASE_PATH } from './base-path';
import { Icon, type IconName } from './icons';
import { otherThan, type Language, type Translate } from './locale';
import { tabHref } from './portal-tabs';
import { organisationSwitchHref, passkeysHref, recoveryCodesHref } from './session';
import { SignOut } from './sign-out';

/** The menu again, behind a button, for a screen too narrow for the side menu. */
const Drawer = ({
  menu,
  label,
}: {
  readonly menu: ReactNode;
  readonly label: string;
}): ReactNode => (
  <details className="me-drawer lg:hidden">
    <summary
      className="flex size-10 cursor-pointer list-none items-center justify-center rounded-xl border border-border bg-card"
      aria-label={label}
    >
      <Icon name="menu" />
    </summary>
    <div className="me-drawer-panel fixed inset-y-0 start-0 z-40 w-72 max-w-[85vw] shadow-2xl">
      {menu}
    </div>
  </details>
);

/** One entry of the account menu. */
const MenuLink = ({
  href,
  icon,
  label,
}: {
  readonly href: string;
  readonly icon: IconName;
  readonly label: string;
}): ReactNode => (
  <li>
    <a className="me-menu-link" href={href}>
      <Icon name={icon} size={18} />
      {label}
    </a>
  </li>
);

/** The top of the account menu: the reader's name and employee number. */
const AccountHeading = ({
  t,
  name,
  employeeNumber,
}: {
  readonly t: Translate;
  readonly name: string | undefined;
  readonly employeeNumber: string | undefined;
}): ReactNode => (
  <div className="border-b border-border px-3 pt-1 pb-3">
    <p className="truncate font-semibold">{name ?? t('portal.greetingAnonymous')}</p>
    {employeeNumber === undefined ? null : (
      <p className="text-sm text-muted-foreground" dir="ltr">
        {employeeNumber}
      </p>
    )}
  </div>
);

/** The reader's initials, opening their account menu. */
const AccountMenu = ({
  t,
  language,
  name,
  employeeNumber,
  switchOrganisation,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly name: string | undefined;
  readonly employeeNumber: string | undefined;
  readonly switchOrganisation: boolean;
}): ReactNode => (
  <details className="me-account relative">
    <summary
      className="flex cursor-pointer list-none items-center gap-1.5 rounded-full p-0.5 pe-2 hover:bg-muted"
      aria-label={t('ui.account')}
    >
      <span
        aria-hidden="true"
        className="me-avatar inline-flex size-10 items-center justify-center rounded-full text-sm font-bold"
      >
        {initialsOf(name)}
      </span>
      <Icon name="chevronDown" size={16} />
    </summary>
    <div className="absolute end-0 top-12 z-30 w-64 rounded-2xl border border-border bg-card p-2 text-card-foreground shadow-xl">
      <AccountHeading t={t} name={name} employeeNumber={employeeNumber} />
      <ul className="flex flex-col gap-0.5 pt-2 text-sm">
        <MenuLink
          href={tabHref('profile', language)}
          icon="user"
          label={t('portal.tabs.profile')}
        />
        <MenuLink
          href={recoveryCodesHref(language, `${BASE_PATH}/`)}
          icon="shield"
          label={t('portal.recoveryCodes')}
        />
        <MenuLink href={passkeysHref(language)} icon="shield" label={t('portal.passkeys')} />
        {switchOrganisation ? (
          <MenuLink
            href={organisationSwitchHref(language, `${BASE_PATH}/`)}
            icon="switch"
            label={t('portal.switchOrganisation')}
          />
        ) : null}
        <li className="mt-1 border-t border-border pt-1">
          <SignOut label={t('portal.signOut')} home={`${BASE_PATH}/`} />
        </li>
      </ul>
    </div>
  </details>
);

/**
 * The white bar along the top of every page (owner mockups, 10 Dec 2026): the menu button on a
 * phone, the search, the language switch, the alerts bell, and the reader's initials opening their account menu (profile,
 * two-step sign-in, organisation switch, sign-out).
 *
 * Disclosures rather than script, so both menus open with the keyboard and without JavaScript.
 */
export const TopBar = ({
  t,
  language,
  switchLanguageHref,
  name,
  employeeNumber,
  switchOrganisation = true,
  signedIn,
  menu,
  extras,
  bell,
}: {
  readonly t: Translate;
  readonly language: Language;
  /** This page in the other language. */
  readonly switchLanguageHref: string;
  readonly name: string | undefined;
  readonly employeeNumber: string | undefined;
  /** False for somebody with only one organisation (owner, 31 Dec 2026). */
  readonly switchOrganisation?: boolean;
  readonly signedIn: boolean;
  /** The menu again, for a screen too narrow for the side menu. */
  readonly menu: ReactNode;
  /** Anything else the bar carries before the language switch. */
  readonly extras?: ReactNode;
  /** The alerts bell, beside the language switch. */
  readonly bell?: ReactNode;
}): ReactNode => (
  <header className="me-topbar sticky top-0 z-20 flex items-center gap-3 border-b border-border px-4 py-2.5 lg:px-6">
    {menu === null ? null : <Drawer menu={menu} label={t('portal.menu')} />}
    <div className="flex min-w-0 flex-1 items-center">{extras}</div>
    <a
      href={switchLanguageHref}
      lang={otherThan(language)}
      className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-muted"
    >
      <Icon name="globe" />
      <span className="sr-only sm:not-sr-only">{t('portal.switchLanguage')}</span>
    </a>
    {bell}
    {signedIn ? (
      <AccountMenu
        t={t}
        language={language}
        name={name}
        employeeNumber={employeeNumber}
        switchOrganisation={switchOrganisation}
      />
    ) : null}
  </header>
);
