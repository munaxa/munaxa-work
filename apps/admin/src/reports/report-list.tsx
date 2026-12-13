import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';

import type { Language, Translate } from '../shell/locale';
import { REPORT_GROUPS, type ReportDefinition, type ReportGroup, type ReportId } from './catalogue';

/**
 * The left side of the report builder (owner, 13 Dec 2026): a search box and every report the
 * person may download, grouped as HR thinks of them. Plain links and a GET form, so it works
 * before any script has loaded.
 */

export const titleOf = (t: Translate, id: ReportId): string =>
  t(`admin.reports.report.${id}.title`);

/** The reports whose title or description holds every word typed, in either case. */
export const matching = (
  t: Translate,
  reports: readonly ReportDefinition[],
  query: string | undefined,
): readonly ReportDefinition[] => {
  const words = (query ?? '').toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  if (words.length === 0) return reports;
  return reports.filter((report) => {
    const text =
      `${titleOf(t, report.id)} ${t(`admin.reports.report.${report.id}.lead`)}`.toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  });
};

export const linkTo = (language: Language, id: string, query: string | undefined): string =>
  `/reports?lang=${language}&report=${encodeURIComponent(id)}${
    query === undefined || query === '' ? '' : `&q=${encodeURIComponent(query)}`
  }`;

const ReportLink = ({
  t,
  language,
  report,
  active,
  query,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly report: ReportDefinition;
  readonly active: boolean;
  readonly query: string | undefined;
}): ReactNode => (
  <li>
    <a
      href={linkTo(language, report.id, query)}
      aria-current={active ? 'page' : undefined}
      className={
        active
          ? 'block rounded-md border-s-2 border-[#5b1a2b] bg-[#f6eef1] px-3 py-1.5 text-sm font-semibold text-[#5b1a2b]'
          : 'block rounded-md px-3 py-1.5 text-sm text-[#1a1a1f] hover:bg-muted'
      }
    >
      {titleOf(t, report.id)}
    </a>
  </li>
);

const SearchBox = ({
  t,
  language,
  selected,
  query,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly selected: string | undefined;
  readonly query: string | undefined;
}): ReactNode => (
  <form method="get" action="/reports" role="search">
    <input type="hidden" name="lang" value={language} />
    {selected === undefined ? null : <input type="hidden" name="report" value={selected} />}
    <label className="sr-only" htmlFor="report-search">
      {t('admin.reports.find')}
    </label>
    <input
      id="report-search"
      name="q"
      type="search"
      defaultValue={query}
      placeholder={t('admin.reports.find')}
      className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
    />
  </form>
);

export const ReportList = ({
  t,
  language,
  reports,
  selected,
  query,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly reports: readonly ReportDefinition[];
  readonly selected: string | undefined;
  readonly query: string | undefined;
}): ReactNode => {
  const found = matching(t, reports, query);
  const byGroup = (group: ReportGroup) => found.filter((report) => report.group === group);
  return (
    <Card className="flex flex-col gap-4 p-4 lg:sticky lg:top-24">
      <SearchBox t={t} language={language} selected={selected} query={query} />
      {found.length === 0 ? (
        <p className="px-1 text-sm text-muted-foreground">{t('admin.reports.noMatch')}</p>
      ) : null}
      <nav aria-label={t('admin.reports.title')} className="flex flex-col gap-3">
        {REPORT_GROUPS.map((group) => {
          const mine = byGroup(group);
          if (mine.length === 0) return null;
          return (
            <div key={group} className="flex flex-col gap-1">
              <p className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t(`admin.reports.group.${group}`)}
              </p>
              <ul className="flex flex-col gap-0.5">
                {mine.map((report) => (
                  <ReportLink
                    key={report.id}
                    t={t}
                    language={language}
                    report={report}
                    active={report.id === selected}
                    query={query}
                  />
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
    </Card>
  );
};
