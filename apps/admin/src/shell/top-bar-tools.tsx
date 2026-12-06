'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPalette,
  UserMenu,
} from '@munaxa/ui';

import { navIcon } from './nav-icons';
import { PeopleGroup, usePeopleSearch, type PeopleLabels } from './people-search-results';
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
    className="work-jump group flex h-9 w-full max-w-xs items-center gap-2 rounded-xl border border-border bg-card px-3 text-start text-sm text-muted-foreground shadow-xs transition-[border-color,box-shadow,color] hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
      <CommandGroup key={group.id} {...(group.title === undefined ? {} : { heading: group.title })}>
        {group.items.map((item) => (
          <CommandItem
            key={item.id}
            value={`${item.label} ${item.keywords ?? ''} ${item.id}`}
            onSelect={() => {
              onPick();
              window.location.assign(item.href);
            }}
          >
            <span className="text-muted-foreground">{navIcon(item.icon ?? item.id)}</span>
            {item.label}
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
 * could already open; screens come from the menu the rail shows. The palette is the platform's
 * (`CommandPalette`), so focus trapping, Escape and focus return are the dialog's.
 */
export const JumpTo = ({
  groups,
  label,
  placeholder,
  empty,
  language,
  people,
}: {
  readonly groups: readonly JumpGroup[];
  readonly label: string;
  readonly placeholder: string;
  readonly empty: string;
  readonly language: string;
  readonly people: PeopleLabels;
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
      <CommandPalette open={open} onClose={close} title={label}>
        <CommandInput
          ref={input}
          placeholder={placeholder}
          value={query}
          onValueChange={setQuery}
        />
        <p aria-live="polite" className="sr-only">
          {busy ? people.searching : ''}
        </p>
        {hits.length === 0 ? <CommandEmpty>{busy ? people.searching : empty}</CommandEmpty> : null}
        <CommandList>
          <PeopleGroup hits={hits} labels={people} onPick={close} />
          <JumpList groups={groups} onPick={close} />
        </CommandList>
      </CommandPalette>
    </>
  );
};

/**
 * Today's date and the time, in the reader's language, as the demo's top bar shows it.
 *
 * Drawn only after the page is in the browser: the server does not know the reader's time zone, and
 * a server-rendered time would be the wrong one for a moment and then jump. Digits stay Latin, as
 * everywhere else in this portal. Not a live region: a clock that announced itself every minute
 * would be noise.
 */
export const Clock = ({ language }: { readonly language: string }): ReactNode => {
  const [now, setNow] = useState<Date | undefined>(undefined);

  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 15_000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  const locale = language === 'ar' ? 'ar' : 'en-GB';
  const day =
    now === undefined
      ? undefined
      : new Intl.DateTimeFormat(locale, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          numberingSystem: 'latn',
        }).format(now);
  const time =
    now === undefined
      ? undefined
      : new Intl.DateTimeFormat(locale, {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
          numberingSystem: 'latn',
        }).format(now);

  return (
    <span className="hidden h-9 min-w-[9.5rem] items-center gap-2 rounded-xl border border-border bg-card px-3 text-xs text-muted-foreground shadow-xs md:inline-flex">
      <span className="shrink-0 [&_svg]:size-3.5">{navIcon('clock')}</span>
      {now === undefined ? null : (
        <time dateTime={now.toISOString()} className="work-fade-in flex items-center gap-1.5">
          <span className="font-semibold tabular-nums text-foreground">{time}</span>
          <span>{day}</span>
        </time>
      )}
    </span>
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

/**
 * Who is signed in, in which company, and what they can do about it: switch company, manage
 * two-step sign-in, sign out. The platform's `UserMenu`, so the menu's keyboard and focus are the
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
  signOutLabel,
  signOutDestination,
}: {
  readonly name: string;
  readonly company: string | undefined;
  readonly label: string;
  readonly switchLabel: string;
  readonly switchHref: string;
  readonly twoStepLabel: string;
  readonly twoStepHref: string;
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
      {
        id: 'switch',
        label: switchLabel,
        onSelect: () => {
          window.location.assign(switchHref);
        },
      },
      {
        id: 'two-step',
        label: twoStepLabel,
        onSelect: () => {
          window.location.assign(twoStepHref);
        },
      },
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
