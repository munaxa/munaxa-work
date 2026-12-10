import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';

import {
  GROUP_ICON,
  hrefIn,
  labelOf,
  navigationFor,
  type NavigationDestination,
} from '../shell/navigation';
import { navIcon } from '../shell/nav-icons';
import type { Translate } from '../shell/locale';
import type { SessionProfile } from '../shell/session-profile';
import { UiIcon } from '../shell/ui-icons';

/**
 * The Home of the 10 Dec 2026 redesign (owner mockup): the company card beside today's attendance,
 * and the quick access to every screen the reader can open, one tile per menu group.
 *
 * The mockup's card named the product ("Munaxa Work") and a made-up company, and gave 10 Dec as a
 * Tuesday. Here the card names the reader's own company and greets them, and the date is today's,
 * in the company's time zone, in the reader's language.
 */

/** A `YYYY-MM-DD` day as the reader reads a date: weekday, day, month and year. */
export const dayInWords = (day: string, language: string): string =>
  new Intl.DateTimeFormat(language === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));

export const WelcomeCard = ({
  t,
  name,
  company,
  today,
  language,
  summary,
}: {
  readonly t: Translate;
  readonly name: string | undefined;
  readonly company: string | undefined;
  readonly today: string;
  readonly language: string;
  readonly summary: ReactNode;
}): ReactNode => (
  <Card className="work-panel flex flex-col justify-center gap-3 rounded-2xl p-6">
    <h2 className="font-display text-2xl font-bold tracking-tight text-primary">
      {company ?? t('admin.home.title')}
    </h2>
    <p className="text-lg font-medium">
      {name === undefined ? t('admin.home.lead') : t('admin.home.greeting').replace('{name}', name)}
    </p>
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <UiIcon name="calendar" size={18} className="shrink-0 text-primary" />
      <span>
        {t('admin.home.today')}: <bdi>{dayInWords(today, language)}</bdi>
      </span>
    </p>
    {summary}
  </Card>
);

interface AccessLink {
  readonly key: string;
  readonly href: string;
  readonly label: string;
  /** A folder's own screens, named in brackets after it. */
  readonly children?: readonly AccessLink[];
}

const AccessAnchor = ({ link }: { readonly link: AccessLink }): ReactNode => (
  <a href={link.href} className="hover:text-primary hover:underline">
    {link.label}
  </a>
);

/** One group of screens: its icon and name, and each of its screens as a link under it. */
const AccessTile = ({
  icon,
  title,
  links,
  separator,
}: {
  readonly icon: string;
  readonly title: string;
  readonly links: readonly AccessLink[];
  readonly separator: string;
}): ReactNode => (
  <li className="work-lift flex items-start gap-3 rounded-xl border border-border bg-background/60 p-3">
    <span
      aria-hidden="true"
      className="work-tone-rose flex size-10 shrink-0 items-center justify-center rounded-full text-[var(--work-ink)]"
    >
      {navIcon(icon)}
    </span>
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="font-semibold">{title}</span>
      <span className="text-xs leading-relaxed text-muted-foreground">
        {links.map((link, index) => (
          <span key={link.key}>
            {index === 0 ? null : separator}
            <AccessAnchor link={link} />
            {link.children === undefined ? null : (
              <>
                {' ('}
                {link.children.map((child, at) => (
                  <span key={child.key}>
                    {at === 0 ? null : separator}
                    <AccessAnchor link={child} />
                  </span>
                ))}
                {')'}
              </>
            )}
          </span>
        ))}
      </span>
    </span>
  </li>
);

const linkOf = (entry: NavigationDestination, t: Translate, language: string): AccessLink => ({
  key: entry.key,
  href: hrefIn(entry.href, language),
  label: t(labelOf(entry)),
  ...(entry.children === undefined
    ? {}
    : { children: entry.children.map((child) => linkOf(child, t, language)) }),
});

/**
 * Every screen the reader can open, one tile per menu group, filtered as the menu is; the reader's
 * own apps on this host come first when they have any.
 */
export const QuickAccess = ({
  t,
  language,
  profile,
  own,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly profile: SessionProfile | undefined;
  readonly own: readonly { readonly key: string; readonly href: string }[];
}): ReactNode => {
  const separator = language === 'ar' ? '، ' : ', ';
  return (
    <Card className="work-panel flex flex-col gap-4 rounded-2xl p-5">
      <h2 className="flex items-center gap-3 font-display text-lg font-bold">
        <span aria-hidden="true" className="text-primary">
          <UiIcon name="grid" size={26} />
        </span>
        {t('admin.home.quickAccess')}
      </h2>
      <ul className="work-stagger grid gap-3 sm:grid-cols-2">
        {own.length === 0 ? null : (
          <AccessTile
            icon="people"
            title={t('admin.home.forYou')}
            separator={separator}
            links={own.map((link) => ({
              key: link.key,
              href: `${link.href}/?lang=${language}`,
              label: t(`admin.home.${link.key}`),
            }))}
          />
        )}
        {navigationFor(profile?.grants).map((section) => (
          <AccessTile
            key={section.key}
            icon={GROUP_ICON[section.key] ?? section.destinations[0]?.key ?? 'home'}
            title={t(`admin.group.${section.key}`)}
            separator={separator}
            links={section.destinations.map((entry) => linkOf(entry, t, language))}
          />
        ))}
      </ul>
    </Card>
  );
};
