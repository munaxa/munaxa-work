import type { ReactNode } from 'react';
import type { WorkSitesView } from '@work/attendance/contracts';

import type { Translate } from '../shell/locale';

import { TileLink, type TileSpec } from './overview-tiles';

/** The four counts above the areas, each leading to its table (owner, 10 Dec 2026: same look). */
export const SiteTiles = ({
  t,
  view,
}: {
  readonly t: Translate;
  readonly view: WorkSitesView;
}): ReactNode => {
  const label = (key: string): string => t(`admin.workSites.tile.${key}`);
  const specs: readonly (TileSpec & { readonly href: string })[] = [
    {
      key: 'sites',
      icon: 'building',
      tone: 'rose',
      label: label('sites'),
      value: view.sites.length,
      href: '#areas',
    },
    {
      key: 'on',
      icon: 'monitorCheck',
      tone: 'green',
      label: label('on'),
      value: view.sites.filter((site) => site.active).length,
      href: '#areas',
    },
    {
      key: 'held',
      icon: 'users',
      tone: 'lavender',
      label: label('held'),
      value: view.rules.filter((rule) => rule.mode === 'site').length,
      href: '#people',
    },
    {
      key: 'remote',
      icon: 'globe',
      tone: 'sky',
      label: label('remote'),
      value: view.rules.filter((rule) => rule.mode === 'remote').length,
      href: '#people',
    },
  ];
  return (
    <ul className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      {specs.map((spec) => (
        <li key={spec.key}>
          <TileLink spec={spec} href={spec.href} open={false} />
        </li>
      ))}
    </ul>
  );
};
