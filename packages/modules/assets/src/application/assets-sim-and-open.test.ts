import { describe, expect, it } from 'vitest';

import {
  ADMINISTRATOR,
  STOREKEEPER,
  ask,
  givenAvailableAsset,
  givenCategory,
  givenCustody,
  harnessFor,
  send,
  attempt,
  tryAsk,
} from './assets-test-harness.js';
import { AssetsPermissions } from './assets-permissions.js';
import { pagedFrom } from './paging.js';
import type { AssetCategoryView, AssetView, CustodyPageView } from '../contracts/views.js';

/**
 * Owner, 13 Dec 2026: an asset may be a SIM card with a mobile number, and the Assets page shows
 * what is with employees and who holds each item.
 */
describe('a SIM card', () => {
  it('belongs to a kind that has a mobile number, and records the number without its spaces', async () => {
    const harness = harnessFor();
    const kind = await givenCategory(harness, { code: 'sim-card', hasMobileNumber: true });
    const list = await harness.as(ADMINISTRATOR, () =>
      ask<readonly AssetCategoryView[]>(harness, { queryName: 'assets.categories' }),
    );
    expect(list.find((one) => one.assetCategoryId === kind)?.hasMobileNumber).toBe(true);

    const registered = await harness.as(STOREKEEPER, () =>
      send<{ assetId: string }>(harness, {
        commandName: 'assets.register-asset',
        assetCategoryId: kind,
        assetTag: 'SIM-0001',
        mobileNumber: '+962 79 123 4567',
      }),
    );
    const asset = await harness.as(STOREKEEPER, () =>
      ask<AssetView>(harness, { queryName: 'assets.read-asset', assetId: registered.assetId }),
    );
    expect(asset.mobileNumber).toBe('+962791234567');
  });

  it('refuses a number that is not a phone number', async () => {
    const harness = harnessFor();
    const kind = await givenCategory(harness, { code: 'sim-card', hasMobileNumber: true });
    const refused = await harness.as(STOREKEEPER, () =>
      attempt(harness, {
        commandName: 'assets.register-asset',
        assetCategoryId: kind,
        assetTag: 'SIM-0002',
        mobileNumber: 'call me',
      }),
    );
    expect(refused.ok).toBe(false);
  });
});

describe('what is out across the company', () => {
  it('lists open custodies only, page by page', async () => {
    const harness = harnessFor();
    await givenCustody(harness, { issuedOn: '2026-08-01' });
    await givenCustody(harness, {
      assetId: await givenAvailableAsset(harness, { assetTag: 'IT-00418' }),
      issuedOn: '2026-08-20',
    });

    const open = await harness.as(ADMINISTRATOR, () =>
      ask<CustodyPageView>(harness, { queryName: 'assets.open-custody', pageSize: 1 }),
    );
    expect(open.total).toBe(2);
    expect(open.items).toHaveLength(1);
    expect(open.items[0]?.state).toBe('open');
  });

  it('leaves out what has come back', async () => {
    const harness = harnessFor();
    const kept = await givenCustody(harness, { issuedOn: '2026-08-01' });
    const returned = await givenCustody(harness, {
      assetId: await givenAvailableAsset(harness, { assetTag: 'IT-00419' }),
      issuedOn: '2026-08-02',
    });
    await harness.as(ADMINISTRATOR, () =>
      send(harness, {
        commandName: 'assets.return-custody',
        assetCustodyId: returned.assetCustodyId,
        expectedVersion: 1,
        returnedOn: '2026-08-20',
      }),
    );

    const open = await harness.as(ADMINISTRATOR, () =>
      ask<CustodyPageView>(harness, { queryName: 'assets.open-custody' }),
    );
    expect(open.items.map((one) => one.assetCustodyId)).toEqual([kept.assetCustodyId]);
    expect(open.total).toBe(1);
  });

  it('never answers more than 200 rows a page', () => {
    expect(pagedFrom({ pageSize: 1000 }).limit).toBe(200);
  });

  it('is refused without the custody read permission', async () => {
    const withoutRead = harnessFor({
      permissions: Object.values(AssetsPermissions).filter(
        (permission) => permission !== AssetsPermissions.custodyRead,
      ),
    });
    const refused = await withoutRead.as(ADMINISTRATOR, () =>
      tryAsk(withoutRead, { queryName: 'assets.open-custody' }),
    );
    expect(refused.ok).toBe(false);
  });
});
