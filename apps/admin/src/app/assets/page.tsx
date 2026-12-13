import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { loadBoard, type AssetsBoard } from '../../assets/api';
import { ASSET_VIEWS, AssetFigures, AssetTable, type AssetTab } from '../../assets/board';
import { AddAssetCard, AddCategoryCard, KindsTable } from '../../assets/manage';
import { directionOf } from '../../assets/locale';
import { employmentNames } from '../../shell/choices';
import { FlashBanner } from '../../shell/form-kit';
import type { Language, Translate } from '../../shell/locale';
import { BUTTON_OUTLINE, BUTTON_PRIMARY, PageHeading, PageTabs } from '../../shell/page-tabs';
import { pageContext, type SearchParameters } from '../../shell/page-context';
import { holds, type SessionProfile } from '../../shell/session-profile';

/**
 * Company > Assets (redesigned, owner 13 Dec 2026): what is with employees in one big card, every
 * item in one table with who holds it now, and tabs All / With employees / In store. The kinds of
 * item are set up under Settings > Asset kinds (`?view=kinds`), with a shortcut here; adding an
 * item is its own view (`?view=add`).
 *
 * Each read stays behind its own grant: a caller without `assets.custody.read` sees the items and
 * no holders; the API checks every write again.
 */

export const metadata: Metadata = { title: 'Assets' };

type PageView = AssetTab | 'kinds' | 'add';

const viewOf = (asked: string | undefined): PageView =>
  asked === 'kinds' || asked === 'add'
    ? asked
    : (ASSET_VIEWS.find((one) => one === asked) ?? 'all');

interface Shared {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly profile: SessionProfile | undefined;
  readonly board: AssetsBoard;
}

const Buttons = ({ t, language, profile }: Omit<Shared, 'back' | 'board'>): ReactNode => (
  <>
    {holds(profile, 'assets.category.read') ? (
      <a href={`/assets?view=kinds&lang=${language}`} className={BUTTON_OUTLINE}>
        ⚙ {t('admin.assets.kindsButton')}
      </a>
    ) : null}
    {holds(profile, 'assets.asset.manage') ? (
      <a href={`/assets?view=add&lang=${language}`} className={BUTTON_PRIMARY}>
        {t('admin.assets.addButton')}
      </a>
    ) : null}
  </>
);

const Search = ({
  t,
  language,
  view,
  search,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly view: AssetTab;
  readonly search: string;
}): ReactNode => (
  <form method="get" action="/assets" className="flex gap-2">
    <input type="hidden" name="lang" value={language} />
    <input type="hidden" name="view" value={view} />
    <input
      name="q"
      defaultValue={search}
      aria-label={t('admin.assets.search')}
      placeholder={t('admin.assets.search')}
      className="h-9 w-full max-w-sm rounded-md border border-border bg-background px-3 text-sm"
    />
    <button type="submit" className={BUTTON_OUTLINE}>
      {t('admin.assets.searchButton')}
    </button>
  </form>
);

const Kinds = ({ t, language, back, profile, board }: Shared): ReactNode => {
  const counts = new Map<string, number>();
  for (const asset of board.assets?.items ?? []) {
    counts.set(asset.assetCategoryId, (counts.get(asset.assetCategoryId) ?? 0) + 1);
  }
  return (
    <>
      {holds(profile, 'assets.category.manage') ? (
        <AddCategoryCard t={t} language={language} back={back} />
      ) : null}
      <KindsTable
        t={t}
        back={back}
        kinds={board.categories ?? []}
        counts={counts}
        canManage={holds(profile, 'assets.category.manage')}
      />
    </>
  );
};

const Register = ({
  shared,
  names,
  view,
  search,
}: {
  readonly shared: Shared;
  readonly names: ReadonlyMap<string, string>;
  readonly view: AssetTab;
  readonly search: string;
}): ReactNode => {
  const { t, language, board } = shared;
  const tab = (key: AssetTab, label: string): { key: string; label: string; href: string } => ({
    key,
    label,
    href: `/assets?view=${key}&lang=${language}`,
  });
  return (
    <>
      <PageTabs
        label={t('admin.assets.tab.label')}
        tabs={[
          tab('all', t('admin.assets.tab.all')),
          tab('with', t('admin.assets.tab.with')),
          tab('store', t('admin.assets.tab.store')),
        ]}
        current={view}
      />
      <AssetFigures t={t} language={language} board={board} names={names} />
      <Search t={t} language={language} view={view} search={search} />
      <AssetTable
        t={t}
        language={language}
        board={board}
        names={names}
        view={view}
        search={search}
      />
    </>
  );
};

const Body = ({
  shared,
  names,
  view,
  search,
}: {
  readonly shared: Shared;
  readonly names: ReadonlyMap<string, string>;
  readonly view: PageView;
  readonly search: string;
}): ReactNode => {
  const { t, language, back, profile, board } = shared;
  if (view === 'kinds') return <Kinds {...shared} />;
  if (view === 'add') {
    return holds(profile, 'assets.asset.manage') ? (
      <AddAssetCard t={t} language={language} back={back} categories={board.categories ?? []} />
    ) : null;
  }
  return <Register shared={shared} names={names} view={view} search={search} />;
};

const headingOf = (view: PageView): string =>
  view === 'kinds'
    ? 'admin.assets.kindsHeading'
    : view === 'add'
      ? 'admin.assets.add'
      : 'admin.assets.heading';

const AssetsPage = async ({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> => {
  const context = await pageContext('/assets', searchParams);
  const { language, t, profile, back } = context;
  const view = viewOf(context.parameter('view'));
  const register = view !== 'kinds' && view !== 'add';
  const [board, names] = await Promise.all([
    loadBoard(),
    register ? employmentNames(language) : Promise.resolve(new Map<string, string>()),
  ]);
  const shared: Shared = { t, language, back, profile, board };

  return (
    <div dir={directionOf(language)} lang={language} className="flex flex-col gap-6 p-8">
      <PageHeading title={t(headingOf(view))} lead={t(`${headingOf(view)}Lead`)}>
        {register ? <Buttons t={t} language={language} profile={profile} /> : undefined}
      </PageHeading>
      <FlashBanner flash={context.flash} language={language} />
      <Body shared={shared} names={names} view={view} search={context.parameter('q') ?? ''} />
    </div>
  );
};

export default AssetsPage;
