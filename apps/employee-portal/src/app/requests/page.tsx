import type { ReactNode } from 'react';

import type { ClaimView } from '../../claims/views';
import { FilterBar, RequestList, StatusTabs } from '../../leave/all-requests';
import { countsOf, filtersOf, inRange, rowsOf, shownRows } from '../../leave/request-rows';
import type { LeaveRequestView, LeaveTypeView, Paged } from '../../leave/views';
import { apiGet } from '../../shell/api';
import { Icon, type IconName } from '../../shell/icons';
import { mePage, single, valueOf, type MeContext } from '../../shell/me-page';
import { PageBanner, Panel, Tile } from '../../shell/page-parts';
import { tabHref } from '../../shell/portal-tabs';

/** How many requests there are, and how many of each status. */
const CountTiles = ({
  counts,
  t,
}: {
  readonly counts: ReturnType<typeof countsOf>;
  readonly t: MeContext['t'];
}): ReactNode => (
  <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
    <Tile icon="send" tone="rose" label={t('ui.requests.total')} value={String(counts.all)} />
    <Tile
      icon="hourglass"
      tone="amber"
      label={t('ui.requests.status.pending')}
      value={String(counts.pending)}
    />
    <Tile
      icon="check"
      tone="green"
      label={t('ui.requests.status.approved')}
      value={String(counts.approved)}
    />
    <Tile
      icon="x"
      tone="red"
      label={t('ui.requests.status.rejected')}
      value={String(counts.rejected)}
    />
  </div>
);

/** Beside the list: the quick ways to ask for more, and tips on asking. */
const SideHelp = ({
  t,
  language,
}: {
  readonly t: MeContext['t'];
  readonly language: MeContext['language'];
}): ReactNode => {
  const actions: readonly (readonly [string, IconName, string])[] = [
    ['request', 'calendarPlus', tabHref('requests', language, '/new')],
    ['overtime', 'clock', `${tabHref('claims', language)}#overtime`],
    ['reimbursement', 'coins', `${tabHref('claims', language)}#reimbursement`],
  ];

  return (
    <aside className="flex flex-col gap-4">
      <Panel icon="zap" title={t('ui.home.quickActions')}>
        <ul className="flex flex-col gap-3">
          {actions.map(([key, icon, href], index) => (
            <li key={key}>
              <a
                href={href}
                className={`flex items-center gap-3 rounded-xl px-4 py-3 font-semibold ${
                  index === 0
                    ? 'bg-primary text-primary-foreground shadow-md'
                    : 'border border-border hover:border-primary/40 hover:text-primary'
                }`}
              >
                <Icon name={icon} />
                <span className="flex-1">{t(`portal.quick.${key}`)}</span>
                <Icon name="chevronEnd" size={16} className="rtl:-scale-x-100" />
              </a>
            </li>
          ))}
        </ul>
      </Panel>
      <section className="me-tone-amber flex flex-col gap-3 rounded-2xl p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <span className="me-tile-value">
            <Icon name="lightbulb" />
          </span>
          {t('ui.requests.tipsTitle')}
        </h2>
        <ul className="flex flex-col gap-2 text-sm">
          {['one', 'two', 'three'].map((tip) => (
            <li key={tip} className="flex gap-2">
              <span className="me-tone-green me-tile-value mt-0.5 shrink-0 rounded-full">
                <Icon name="check" size={16} />
              </span>
              {t(`ui.requests.tips.${tip}`)}
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
};

/**
 * All the reader's requests (owner mockup "My Requests", 10 Dec 2026): leave and claims together,
 * counted by status, filtered, ten to a page, with the quick ways to ask for more beside them.
 */
const RequestsPage = async ({ t, language, parameters }: MeContext): Promise<ReactNode> => {
  const [types, requests, claims] = await Promise.all([
    apiGet<Paged<LeaveTypeView>>('/me/leave/types'),
    apiGet<Paged<LeaveRequestView>>('/me/leave/requests?size=200'),
    apiGet<readonly ClaimView[]>('/me/leave/claims'),
  ]);
  const filters = filtersOf((name) => single(parameters[name]));
  const kept = inRange(
    rowsOf(
      valueOf(requests)?.items ?? [],
      valueOf(claims) ?? [],
      valueOf(types)?.items ?? [],
      t,
      language,
    ),
    filters,
    Date.now(),
  );
  const counts = countsOf(kept);
  const shown = shownRows(kept, filters);

  return (
    <>
      <PageBanner icon="requests" title={t('mine.requests')} lead={t('ui.requests.lead')} />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <CountTiles counts={counts} t={t} />
          <StatusTabs filters={filters} counts={counts} t={t} language={language} />
          <FilterBar filters={filters} t={t} language={language} />
          <RequestList
            rows={shown}
            filters={filters}
            total={shown.length}
            t={t}
            language={language}
          />
        </div>
        <SideHelp t={t} language={language} />
      </div>
    </>
  );
};

export default mePage('requests', RequestsPage);
