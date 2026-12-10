import type { ReactNode } from 'react';

import type { Language, Translate } from './locale';
import { UiIcon } from './ui-icons';

/**
 * "Showing 1–10 of 28" and the page buttons under a list (owner mockups, 10 Dec 2026: Employment,
 * and Attendance's "Fix these"). Plain links, so the address says which page is open and the back
 * button goes back a page. A long list shows the first and last page, the pages around the open
 * one, and "…" between.
 */

const BOX =
  'inline-flex size-10 items-center justify-center rounded-lg border border-border text-sm font-semibold';

/** The pages to offer: 1, the open page and its neighbours, the last; `0` marks a gap. */
export const pageWindow = (current: number, pages: number): readonly number[] => {
  const wanted = new Set([1, pages, current - 1, current, current + 1]);
  const kept = [...wanted].filter((page) => page >= 1 && page <= pages).sort((a, b) => a - b);
  return kept.flatMap((page, index) => {
    const before = kept[index - 1];
    return before !== undefined && page - before > 1 ? [0, page] : [page];
  });
};

export interface PagePosition {
  readonly page: number;
  readonly pages: number;
  /** The first row shown, counted from 1; 0 when none. */
  readonly from: number;
  readonly to: number;
  readonly total: number;
}

/** The page position of a list of `total` rows shown `size` a page. */
export const positionOf = (page: number, size: number, total: number): PagePosition => {
  const pages = Math.max(1, Math.ceil(total / size));
  const open = Math.min(Math.max(1, page), pages);
  const from = total === 0 ? 0 : (open - 1) * size + 1;
  return { page: open, pages, from, to: Math.min(total, open * size), total };
};

const PageStep = ({
  href,
  label,
  children,
}: {
  readonly href: string | undefined;
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode =>
  href === undefined ? (
    <span aria-disabled="true" className={`${BOX} bg-card opacity-40`}>
      <span className="sr-only">{label}</span>
      {children}
    </span>
  ) : (
    <a href={href} aria-label={label} className={`${BOX} bg-card hover:bg-muted`}>
      {children}
    </a>
  );

const Numbers = ({
  current,
  pages,
  href,
}: {
  readonly current: number;
  readonly pages: number;
  readonly href: (page: number) => string;
}): ReactNode =>
  pageWindow(current, pages).map((page, index) => (
    <li key={page === 0 ? `gap-${String(index)}` : page}>
      {page === 0 ? (
        <span aria-hidden="true" className="px-1 text-muted-foreground">
          …
        </span>
      ) : page === current ? (
        <span
          aria-current="page"
          className={`${BOX} border-primary bg-primary text-primary-foreground`}
        >
          <bdi>{page}</bdi>
        </span>
      ) : (
        <a href={href(page)} className={`${BOX} bg-card hover:bg-muted`}>
          <bdi>{page}</bdi>
        </a>
      )}
    </li>
  ));

export const PageNumbers = ({
  t,
  language,
  position,
  href,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly position: PagePosition;
  readonly href: (page: number) => string;
}): ReactNode => {
  const { page, pages } = position;
  const showing = t('admin.pager.showing')
    .replace('{from}', String(position.from))
    .replace('{to}', String(position.to))
    .replace('{total}', String(position.total));
  // The arrows point the way the reader reads: in Arabic "previous" is on the right.
  const flip = language === 'ar' ? 'rotate-180' : '';
  return (
    <nav
      aria-label={t('admin.pager.pages')}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4"
    >
      <p className="text-sm text-muted-foreground">{showing}</p>
      {pages <= 1 ? null : (
        <ul className="flex flex-wrap items-center gap-2">
          <li>
            <PageStep
              href={page > 1 ? href(page - 1) : undefined}
              label={t('admin.pager.previous')}
            >
              <UiIcon name="chevronLeft" size={18} className={flip} />
            </PageStep>
          </li>
          <Numbers current={page} pages={pages} href={href} />
          <li>
            <PageStep
              href={page < pages ? href(page + 1) : undefined}
              label={t('admin.pager.next')}
            >
              <UiIcon name="chevronRight" size={18} className={flip} />
            </PageStep>
          </li>
        </ul>
      )}
    </nav>
  );
};
