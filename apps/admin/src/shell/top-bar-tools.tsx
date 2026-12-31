'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CommandEmpty, CommandGroup, CommandItem, CommandList, UserMenu } from '@munaxa/ui';

import { navIcon } from './nav-icons';
import { PeopleGroup, usePeopleSearch, type PeopleLabels } from './people-search-results';
import {
  PickedHint,
  RowMark,
  SEARCH_GROUP,
  SEARCH_ROW,
  SearchWindow,
  type SearchWindowLabels,
} from './search-window';
import { signOutTo } from './sign-out-button';

/**
 * The top bar of the 2 Dec 2026 restyle (owner request: Work should feel like a modern HR dashboard,
 * with a search field, a clock and an account menu across the top). Three small client pieces, none
 * of which reads data: the menu they offer is the same list the rail shows, already filtered to what
 * the person may open, and every action is a link or the existing sign-out.
 */

export interface JumpGroup {
  readonly id: string;
  readonly title?: string;
  readonly items: readonly JumpItem[];
}

export interface JumpItem {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  /** The rail icon it wears, when it is not the one named by `id`. */
  readonly icon?: string;
  /** More words that find it: its name in the other language, and the words people also use. */
  readonly keywords?: string;
}

/** Ctrl+K on Windows and Linux, ⌘K on a Mac: the shortcut every dashboard has taught people. */
const isShortcut = (event: KeyboardEvent): boolean =>
  (event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k';

/** Calls `toggle` on Ctrl+K / ⌘K anywhere on the page, and says whether this is a Mac. */
const useShortcut = (toggle: () => void): boolean => {
  const [mac, setMac] = useState(false);
  const latest = useRef(toggle);
  latest.current = toggle;
  useEffect(() => {
    setMac(/mac|iphone|ipad/i.test(navigator.userAgent));
    const onKey = (event: KeyboardEvent): void => {
      if (!isShortcut(event)) return;
      event.preventDefault();
      latest.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  return mac;
};

/** The search field itself: a button that looks like one, with the shortcut beside it. */
const JumpField = ({
  label,
  mac,
  onOpen,
}: {
  readonly label: string;
  readonly mac: boolean;
  readonly onOpen: () => void;
}): ReactNode => (
  <button
    type="button"
    onClick={onOpen}
    aria-haspopup="dialog"
    aria-keyshortcuts="Control+K Meta+K"
    className="work-jump group flex h-11 w-full items-center gap-3 rounded-xl border border-border bg-muted/60 px-4 text-start text-sm text-muted-foreground shadow-xs transition-[border-color,box-shadow,color] hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <span className="shrink-0 transition-transform group-hover:scale-110">{navIcon('search')}</span>
    <span className="flex-1 truncate">{label}</span>
    <kbd
      dir="ltr"
      className="hidden rounded-md border border-border bg-muted px-1.5 py-0.5 font-sans text-[11px] font-medium text-muted-foreground sm:inline"
    >
      {mac ? '⌘K' : 'Ctrl K'}
    </kbd>
  </button>
);

/** The screens, grouped as the rail groups them; picking one opens it. */
const JumpList = ({
  groups,
  onPick,
}: {
  readonly groups: readonly JumpGroup[];
  readonly onPick: () => void;
}): ReactNode => (
  <>
    {groups.map((group) => (
      <CommandGroup
        key={group.id}
        className={SEARCH_GROUP}
        {...(group.title === undefined ? {} : { heading: group.title })}
      >
        {group.items.map((item) => (
          <CommandItem
            key={item.id}
            value={`${item.label} ${item.keywords ?? ''} ${item.id}`}
            className={SEARCH_ROW}
            onSelect={() => {
              onPick();
              window.location.assign(item.href);
            }}
          >
            <RowMark>{navIcon(item.icon ?? item.id)}</RowMark>
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            <PickedHint />
          </CommandItem>
        ))}
      </CommandGroup>
    ))}
  </>
);

/**
 * The dialog moves focus to itself when it opens; the reader came to type, so the field takes it.
 */
const useFocusOnOpen = (
  open: boolean,
  input: { readonly current: HTMLInputElement | null },
): void => {
  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => {
      input.current?.focus();
    }, 30);
    return () => {
      window.clearTimeout(timer);
    };
  }, [open, input]);
};

/**
 * The top bar's search: people by name, employee number or email, and screens by name.
 *
 * People come from the API as the signed-in person (`people-search.ts`), so it finds only who they
 * could already open; screens come from the menu the rail shows. The window is Work's own
 * (`search-window.tsx`, owner test 29 Dec 2026), with a close button, Cancel on a phone and the keys
 * named in its footer; focus trapping, Escape and focus return are the platform's focus trap.
 */
export const JumpTo = ({
  groups,
  label,
  empty,
  language,
  people,
  window: windowLabels,
}: {
  readonly groups: readonly JumpGroup[];
  readonly label: string;
  readonly empty: string;
  readonly language: string;
  readonly people: PeopleLabels;
  readonly window: SearchWindowLabels;
}): ReactNode => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement | null>(null);
  const mac = useShortcut(() => {
    setOpen((was) => !was);
  });
  const { hits, busy } = usePeopleSearch(open ? query : '', language);
  const close = (): void => {
    setOpen(false);
    setQuery('');
  };

  useFocusOnOpen(open, input);

  return (
    <>
      <JumpField
        label={label}
        mac={mac}
        onOpen={() => {
          setOpen(true);
        }}
      />
      <SearchWindow
        ref={input}
        open={open}
        onClose={close}
        query={query}
        onQuery={setQuery}
        labels={windowLabels}
      >
        <p aria-live="polite" className="sr-only">
          {busy ? people.searching : ''}
        </p>
        <CommandList>
          {hits.length === 0 ? (
            <CommandEmpty className="py-12">{busy ? people.searching : empty}</CommandEmpty>
          ) : null}
          <PeopleGroup hits={hits} labels={people} onPick={close} />
          <JumpList groups={groups} onPick={close} />
        </CommandList>
      </SearchWindow>
    </>
  );
};

/** One or two letters for the avatar: the first letter of the first two words of the name. */
export const initialsOf = (name: string): string =>
  name
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toUpperCase();

/** A menu entry that opens another page. */
const goTo = (id: string, label: string, href: string) => ({
  id,
  label,
  onSelect: () => {
    window.location.assign(href);
  },
});

/**
 * Who is signed in, in which company, and what they can do about it: switch company, manage
 * two-step sign-in and passkeys, sign out. The platform's `UserMenu`, so the menu's keyboard and focus are the
 * platform's. Every entry was already in the top bar as a link; this gathers them behind the avatar.
 */
export const AccountMenu = ({
  name,
  company,
  label,
  switchLabel,
  switchHref,
  twoStepLabel,
  twoStepHref,
  passkeysLabel,
  passkeysHref,
  signOutLabel,
  signOutDestination,
}: {
  readonly name: string;
  readonly company: string | undefined;
  readonly label: string;
  /** Left out for somebody with only one organisation (owner, 31 Dec 2026). */
  readonly switchLabel?: string;
  readonly switchHref?: string;
  readonly twoStepLabel: string;
  readonly twoStepHref: string;
  /** Identity's Passkeys page (ADR-0018); on Identity's own host, which sends the person back. */
  readonly passkeysLabel?: string;
  readonly passkeysHref?: string;
  readonly signOutLabel: string;
  readonly signOutDestination: string;
}): ReactNode => (
  <UserMenu
    name={name}
    {...(company === undefined ? {} : { description: company })}
    initials={initialsOf(name)}
    label={label}
    className="work-account h-9 rounded-xl bg-card shadow-xs"
    actions={[
      ...(switchLabel === undefined || switchHref === undefined
        ? []
        : [goTo('switch', switchLabel, switchHref)]),
      goTo('two-step', twoStepLabel, twoStepHref),
      ...(passkeysLabel === undefined || passkeysHref === undefined
        ? []
        : [goTo('passkeys', passkeysLabel, passkeysHref)]),
      {
        id: 'sign-out',
        label: signOutLabel,
        destructive: true,
        onSelect: () => {
          void signOutTo(signOutDestination);
        },
      },
    ]}
  />
);
