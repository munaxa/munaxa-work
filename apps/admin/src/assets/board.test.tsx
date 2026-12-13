import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { translator } from '../shell/locale';
import type { AssetsBoard } from './api';
import { AssetFigures, AssetTable, shows } from './board';
import {
  BARE_ASSET,
  EMPLOYMENT_A,
  LAPTOP,
  LAPTOP_ASSET,
  OPEN_CUSTODY,
  SUMMARY,
} from './assets.fixture';
import { CustodySection } from '../employment/record-assets';
import { aFullRecord } from '../employment/record.fixture';

const t = translator('en');

const SIM = { ...BARE_ASSET, mobileNumber: '+962791234567' };

const aBoard = (): AssetsBoard => ({
  assets: { items: [LAPTOP_ASSET, SIM], total: 2 },
  categories: [LAPTOP],
  summary: SUMMARY,
  open: { items: [{ ...OPEN_CUSTODY, assetId: LAPTOP_ASSET.assetId }], total: 1 },
});

const names = new Map([[EMPLOYMENT_A, 'Yazan Haddad']]);

describe('the Assets page (owner, 13 Dec 2026)', () => {
  it('names who holds each item and since when', () => {
    const html = renderToStaticMarkup(
      <AssetTable t={t} language="en" board={aBoard()} names={names} view="all" search="" />,
    );

    expect(html).toContain('Yazan Haddad');
    expect(html).toContain('With employee');
    expect(html).toContain('+962791234567');
  });

  it('shows only the held items on the With employees tab', () => {
    const html = renderToStaticMarkup(
      <AssetTable t={t} language="en" board={aBoard()} names={names} view="with" search="" />,
    );

    expect(html).toContain(LAPTOP_ASSET.assetTag);
    expect(html).not.toContain('+962791234567');
  });

  it('finds an item by its mobile number or its holder', () => {
    expect(shows(SIM, undefined, 'all', '0791')).toBe(false);
    expect(shows(SIM, undefined, 'all', '96279')).toBe(true);
    expect(shows(LAPTOP_ASSET, 'Yazan Haddad', 'all', 'yazan')).toBe(true);
  });

  it('leads with what is with employees', () => {
    const html = renderToStaticMarkup(
      <AssetFigures t={t} language="en" board={aBoard()} names={names} />,
    );

    expect(html).toContain('Assets with employees');
    expect(html).toContain(String(SUMMARY.openCount));
  });
});

describe("a person's assets on their page", () => {
  it('lists what they hold now with a way to take it back', () => {
    const record = {
      ...aFullRecord(),
      custodyNow: {
        items: [{ ...OPEN_CUSTODY, assetId: LAPTOP_ASSET.assetId }],
        total: 1,
        asAt: '2026-08-27',
      },
      custody: {
        items: [{ ...OPEN_CUSTODY, assetId: LAPTOP_ASSET.assetId }],
        total: 1,
        asAt: '2026-08-27',
      },
      custodyTags: new Map([[LAPTOP_ASSET.assetId, LAPTOP_ASSET.assetTag]]),
    };
    const html = renderToStaticMarkup(<CustodySection t={t} language="en" record={record} />);

    expect(html).toContain(LAPTOP_ASSET.assetTag);
    expect(html).toContain('Take back');
    expect(html).toContain(`href="/assets/${LAPTOP_ASSET.assetId}?lang=en"`);
  });
});
