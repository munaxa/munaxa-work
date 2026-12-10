import type { ReactNode } from 'react';

import type { Language, Translate } from '../shell/locale';
import { UiIcon } from '../shell/ui-icons';

import { pageHref, type DirectoryPage, type DirectoryQuery } from './directory-query';

/**
 * "Showing 1–10 of 28" and the page buttons under the Employment list (owner mockup, 10 Dec 2026).
 * Plain links, so the address says which page is open and the back button goes back a page.
 */

const BOX =
  'inline-flex size-10 items-center justify-center rounded-lg border border-border text-sm font-semibold';

export const DirectoryPager = ({
  t,
  language,
  query,
  asOf,
  result,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly query: DirectoryQuery;
  readonly asOf: string | undefined;
  readonly result: DirectoryPage;
}): ReactNode => {
  const href = (page: number): string => pageHref(language, query, asOf, page);
  const showing = t('admin.employment.showing')
    .replace('{from}', String(result.from))
    .replace('{to}', String(result.to))
    .replace('{total}', String(result.matching));
  // The arrows point the way the reader reads: in Arabic "previous" is on the right.
  const flip = language === 'ar' ? 'rotate-180' : '';
  return (
    <nav
      aria-label={t('admin.employment.pages')}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4"
    >
      <p className="text-sm text-muted-foreground">{showing}</p>
      {result.pages <= 1 ? null : (
        <ul className="flex items-center gap-2">
          <li>
            <PageStep
              href={result.page > 1 ? href(result.page - 1) : undefined}
              label={t('admin.employment.previous')}
            >
              <UiIcon name="chevronLeft" size={18} className={flip} />
            </PageStep>
          </li>
          <PageNumbers current={result.page} pages={result.pages} href={href} />
          <li>
            <PageStep
              href={result.page < result.pages ? href(result.page + 1) : undefined}
              label={t('admin.employment.next')}
            >
              <UiIcon name="chevronRight" size={18} className={flip} />
            </PageStep>
          </li>
        </ul>
      )}
    </nav>
  );
};

/** The numbered page buttons; the open page is marked and not a link. */
const PageNumbers = ({
  current,
  pages,
  href,
}: {
  readonly current: number;
  readonly pages: number;
  readonly href: (page: number) => string;
}): ReactNode =>
  Array.from({ length: pages }, (_, index) => index + 1).map((page) => (
    <li key={page}>
      {page === current ? (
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
