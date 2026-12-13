import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { AssetCategoryView, AssetView, CustodyView } from '@work/assets/contracts';

import { StatBoard } from '../shell/stat-board';
import { Pill, type PillTone } from '../shell/page-tabs';
import type { Language, Translate } from '../shell/locale';
import type { AssetsBoard } from './api';
import { nameIn } from './locale';

/**
 * Company > Assets, redesigned (owner, 13 Dec 2026): one big card for what is with employees, four
 * plain figures, then one table of every item with who holds it now. Tabs filter the same rows.
 */

export const ASSET_VIEWS = ['all', 'with', 'store'] as const;
export type AssetTab = (typeof ASSET_VIEWS)[number];

export interface BoardProps {
  readonly t: Translate;
  readonly language: Language;
  readonly board: AssetsBoard;
  readonly names: ReadonlyMap<string, string>;
}

/** Who holds each item now, by asset. */
export const holders = (board: AssetsBoard): ReadonlyMap<string, CustodyView> =>
  new Map((board.open?.items ?? []).map((custody) => [custody.assetId, custody]));

const inStore = (asset: AssetView, held: boolean): boolean =>
  !held && asset.status !== 'retired' && asset.status !== 'under_repair';

const shortDate = (value: string | undefined): string => {
  if (value === undefined) return '—';
  const [year, month, day] = value.slice(0, 10).split('-');
  return `${day ?? ''}/${month ?? ''}/${year ?? ''}`;
};

export const AssetFigures = ({ t, language, board }: BoardProps): ReactNode => {
  const items = board.assets?.items ?? [];
  const held = holders(board);
  const count = (test: (asset: AssetView) => boolean): number | undefined =>
    board.assets === undefined ? undefined : items.filter(test).length;
  const oldest = board.summary?.oldestIssuedOn;
  return (
    <StatBoard
      lead={{
        key: 'with',
        label: t('admin.assets.board.with'),
        value: board.summary?.openCount ?? board.open?.total,
        ...(oldest === undefined
          ? {}
          : { hint: t('admin.assets.board.oldest').replace('{date}', shortDate(oldest)) }),
        action: { label: t('admin.assets.board.see'), href: `/assets?view=with&lang=${language}` },
      }}
      figures={[
        {
          key: 'store',
          label: t('admin.assets.board.store'),
          value: count((asset) => inStore(asset, held.has(asset.assetId))),
          href: `/assets?view=store&lang=${language}`,
        },
        {
          key: 'repair',
          label: t('admin.assets.board.repair'),
          value: count((asset) => asset.status === 'under_repair'),
        },
        {
          key: 'retired',
          label: t('admin.assets.board.retired'),
          value: count((asset) => asset.status === 'retired'),
        },
        { key: 'total', label: t('admin.assets.board.total'), value: board.assets?.total },
      ]}
    />
  );
};

const kindName = (
  categories: readonly AssetCategoryView[] | undefined,
  id: string,
  language: Language,
): string => {
  const kind = categories?.find((one) => one.assetCategoryId === id);
  return kind === undefined ? '—' : (nameIn(kind.name, language) ?? kind.code);
};

const toneOf = (asset: AssetView, held: boolean): PillTone => {
  if (held) return 'approved';
  if (asset.status === 'available') return 'done';
  if (asset.status === 'retired') return 'refused';
  return asset.status === 'under_repair' ? 'waiting' : 'neutral';
};

const pillOf = (t: Translate, asset: AssetView, held: boolean): string =>
  held ? t('admin.assets.pill.with') : t(`admin.assets.pill.${asset.status}`);

/** True when the row matches the tab and the search words. */
export const shows = (
  asset: AssetView,
  holder: string | undefined,
  view: AssetTab,
  search: string,
): boolean => {
  const held = holder !== undefined;
  if (view === 'with' && !held) return false;
  if (view === 'store' && !inStore(asset, held)) return false;
  const words = search.trim().toLowerCase();
  if (words === '') return true;
  return [asset.assetTag, asset.serialNumber, asset.mobileNumber, holder]
    .filter((one): one is string => one !== undefined)
    .some((one) => one.toLowerCase().includes(words));
};

const Th = ({ children }: { readonly children?: ReactNode }): ReactNode => (
  <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">{children}</th>
);

const Row = ({
  t,
  language,
  asset,
  kind,
  custody,
  holder,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly asset: AssetView;
  readonly kind: string;
  readonly custody: CustodyView | undefined;
  readonly holder: string | undefined;
}): ReactNode => (
  <tr className="border-t border-border">
    <td className="px-4 py-3 font-semibold">{asset.assetTag}</td>
    <td className="px-4 py-3">
      <span className="inline-block rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">
        {kind}
      </span>
    </td>
    <td className="px-4 py-3 tabular-nums" dir="ltr">
      {asset.mobileNumber ?? asset.serialNumber ?? '—'}
    </td>
    <td className="px-4 py-3">
      {custody === undefined ? (
        '—'
      ) : (
        <>
          <span className="font-medium">{holder ?? '—'}</span>
          <span className="block text-xs text-muted-foreground">
            {t('admin.assets.since').replace('{date}', shortDate(custody.issuedOn))}
          </span>
        </>
      )}
    </td>
    <td className="px-4 py-3">
      <Pill tone={toneOf(asset, custody !== undefined)}>
        {pillOf(t, asset, custody !== undefined)}
      </Pill>
    </td>
    <td className="px-4 py-3 text-end">
      <a
        href={`/assets/${asset.assetId}?lang=${language}`}
        className="text-sm font-semibold text-[#5b1a2b] hover:underline"
      >
        {t('admin.assets.open')}
      </a>
    </td>
  </tr>
);

export const AssetTable = ({
  t,
  language,
  board,
  names,
  view,
  search,
}: BoardProps & { readonly view: AssetTab; readonly search: string }): ReactNode => {
  if (board.assets === undefined) {
    return <p className="text-sm text-muted-foreground">{t('admin.assets.withheld')}</p>;
  }
  const held = holders(board);
  const rows = board.assets.items.filter((asset) => {
    const custody = held.get(asset.assetId);
    const holder = custody === undefined ? undefined : (names.get(custody.employmentId) ?? '');
    return shows(asset, holder, view, search);
  });
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('admin.assets.none')}</p>;
  }
  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full text-sm">
        <thead className="border-b border-border">
          <tr>
            <Th>{t('admin.assets.column.tag')}</Th>
            <Th>{t('admin.assets.column.kind')}</Th>
            <Th>{t('admin.assets.column.serial')}</Th>
            <Th>{t('admin.assets.column.holder')}</Th>
            <Th>{t('admin.assets.column.status')}</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {rows.map((asset) => {
            const custody = held.get(asset.assetId);
            return (
              <Row
                key={asset.assetId}
                t={t}
                language={language}
                asset={asset}
                kind={kindName(board.categories, asset.assetCategoryId, language)}
                custody={custody}
                holder={custody === undefined ? undefined : names.get(custody.employmentId)}
              />
            );
          })}
        </tbody>
      </table>
    </Card>
  );
};
