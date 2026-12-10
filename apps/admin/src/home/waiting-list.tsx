import type { ReactNode } from 'react';

import { navIcon } from '../shell/nav-icons';
import type { Translate } from '../shell/locale';

import type { WaitingItem, WaitingKind } from './waiting';

/**
 * One list of what waits for the reader, wherever it waits (owner test 10 Dec 2026), each row
 * opening the page where it is answered: the leave queues, the claims, the team website, or the
 * approval itself.
 */

const ICON: Readonly<Record<WaitingKind, string>> = {
  approval: 'approvals',
  doctor: 'leave',
  hrLeave: 'leave',
  hrClaim: 'claims',
  teamLeave: 'leave',
  teamClaim: 'claims',
};

/** A catalogue entry when there is one, else the value as published. */
const labelOr = (t: Translate, key: string, fallback: string | undefined): string | undefined => {
  const value = t(key);
  return value === key ? fallback : value;
};

const WaitingRow = ({
  t,
  item,
}: {
  readonly t: Translate;
  readonly item: WaitingItem;
}): ReactNode => {
  const title =
    item.kind === 'approval'
      ? labelOr(t, `admin.home.subject.${item.title ?? ''}`, item.title)
      : (item.title ?? t(`admin.home.waiting.${item.kind}`));
  return (
    <li className="border-t border-border first:border-t-0">
      <a
        href={item.href}
        className="group -mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-muted/60"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
          >
            {navIcon(ICON[item.kind])}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">
              {item.who === undefined ? title : `${item.who} · ${title ?? ''}`}
            </span>
            <span className="text-sm text-muted-foreground">
              {t(`admin.home.waiting.${item.kind}`)} · <bdi>{item.date}</bdi>
            </span>
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center rounded-lg border border-border px-3 py-1 text-sm font-semibold text-primary transition-colors group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground">
          {t('admin.home.review')}
        </span>
      </a>
    </li>
  );
};

export const WaitingList = ({
  t,
  items,
}: {
  readonly t: Translate;
  readonly items: readonly WaitingItem[];
}): ReactNode => (
  <ul className="work-stagger flex flex-col">
    {items.map((item) => (
      <WaitingRow key={item.id} t={t} item={item} />
    ))}
  </ul>
);
