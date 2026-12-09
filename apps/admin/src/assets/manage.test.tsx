import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./asset-actions', () => ({
  addAsset: vi.fn(),
  addAssetCategory: vi.fn(),
  handOverAsset: vi.fn(),
  moveAsset: vi.fn(),
  returnAsset: vi.fn(),
}));

import { AddAssetCard, AssetActions } from './manage';
import { LAPTOP, LAPTOP_ASSET, anAssetCustody, anUnheldAssetCustody } from './assets.fixture';
import { translator } from '../shell/locale';

/**
 * HR's asset forms (owner, 9 Dec 2026): an item nobody holds can be handed over, a held one can
 * only be taken back, and a person without the permission sees no form at all.
 */

const t = translator('en');
const common = {
  t,
  back: '/assets/x?lang=en',
  employees: [{ value: 'e1', label: 'Reem Haddad · axa0123' }],
  today: '2026-12-09',
};
const all = { canMove: true, canAssign: true, canReturn: true };

describe('the asset forms', () => {
  it('offers the hand-over for an item ready to hand out that nobody holds', () => {
    const html = renderToStaticMarkup(
      <AssetActions
        {...common}
        {...all}
        asset={{ ...LAPTOP_ASSET, status: 'available' }}
        custody={anUnheldAssetCustody()}
      />,
    );
    expect(html).toContain(t('admin.assets.handOver'));
    expect(html).toContain('Reem Haddad');
    expect(html).not.toContain(t('admin.assets.giveBack'));
  });

  it('offers only the return while somebody holds it', () => {
    const html = renderToStaticMarkup(
      <AssetActions
        {...common}
        {...all}
        asset={{ ...LAPTOP_ASSET, status: 'available' }}
        custody={anAssetCustody()}
      />,
    );
    expect(html).toContain(t('admin.assets.giveBack'));
    expect(html).not.toContain(t('admin.assets.handOver'));
  });

  it('shows nothing to a person without the permissions', () => {
    const html = renderToStaticMarkup(
      <AssetActions
        {...common}
        canMove={false}
        canAssign={false}
        canReturn={false}
        asset={{ ...LAPTOP_ASSET, status: 'available' }}
        custody={anUnheldAssetCustody()}
      />,
    );
    expect(html).not.toContain('<form');
  });

  it('lists the kinds of item to choose from', () => {
    const html = renderToStaticMarkup(
      <AddAssetCard t={t} language="en" back="/assets" categories={[LAPTOP]} />,
    );
    expect(html).toContain(LAPTOP.name.en);
  });
});
