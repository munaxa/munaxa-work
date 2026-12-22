import type { ReactNode } from 'react';

import { SideMenu, SideMenuGroup, SideMenuRow } from '../shell/side-menu';
import { Pill } from '../shell/page-tabs';
import type { Translate } from '../shell/locale';
import { personName } from './chart';
import { textIn, type Language } from './locale';
import type { CompanyStructure } from './structure-data';
import { PositionChange } from './position-change';
import { EntityDelete, LevelDelete, PositionDelete, UnitDelete } from './structure-delete';
import type { SessionProfile } from '../shell/session-profile';

/**
 * The list pages of Settings > Company structure (owner, 13 Dec 2026): the same menu on the left,
 * one table on the right. Departments, Positions, Levels and Legal entities.
 */

export const STRUCTURE_VIEWS = [
  'chart',
  'departments',
  'positions',
  'levels',
  'entities',
  'sites',
  'week',
  'holidays',
  'general',
] as const;
export type StructureView = (typeof STRUCTURE_VIEWS)[number];

export interface ListProps {
  readonly t: Translate;
  readonly language: Language;
  readonly structure: CompanyStructure;
  /** Where a Delete comes back to, and who is looking: Delete shows only with both. */
  readonly back?: string;
  readonly profile?: SessionProfile | undefined;
}

const Th = ({ children }: { readonly children?: ReactNode }): ReactNode => (
  <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">{children}</th>
);

const Td = ({
  children,
  strong = false,
}: {
  readonly children: ReactNode;
  readonly strong?: boolean;
}): ReactNode => <td className={`px-4 py-3 ${strong ? 'font-semibold' : ''}`}>{children}</td>;

const Table = ({
  heads,
  children,
}: {
  readonly heads: readonly string[];
  readonly children: ReactNode;
}): ReactNode => (
  <div className="overflow-x-auto rounded-2xl border border-border bg-card">
    <table className="w-full text-sm">
      <thead className="border-b border-border">
        <tr>
          {heads.map((head, index) => (
            <Th key={`${String(index)}-${head}`}>{head}</Th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);

export const DepartmentsList = ({ t, language, structure, ...rest }: ListProps): ReactNode => (
  <Table
    heads={[
      t('admin.org.unitName'),
      t('admin.org.level'),
      t('admin.org.parent'),
      t('admin.org.panel.head'),
      t('admin.org.panel.people'),
      t('admin.org.board.open'),
      '',
    ]}
  >
    {structure.units.map((placed) => {
      const { node, parentId } = placed;
      const facts = structure.facts.get(node.unit.id);
      const parent = structure.units.find((one) => one.node.unit.id === parentId)?.node.unit;
      return (
        <tr key={node.unit.id} className="border-t border-border">
          <Td strong>
            <a
              href={`/organization?lang=${language}&unit=${node.unit.id}#unit`}
              className="hover:underline"
            >
              {textIn(node.unit.name, language)}
            </a>
          </Td>
          <Td>
            {textIn(
              structure.unitTypes.find((one) => one.id === node.unit.unitTypeId)?.name,
              language,
            )}
          </Td>
          <Td>{parent === undefined ? '—' : textIn(parent.name, language)}</Td>
          <Td>{personName(facts?.head, language) ?? t('admin.org.noHead')}</Td>
          <Td>{facts?.people.length ?? 0}</Td>
          <Td>{facts?.open ?? 0}</Td>
          <UnitDelete t={t} structure={structure} unit={placed} {...rest} />
        </tr>
      );
    })}
  </Table>
);

/** Every position, where it is budgeted or held, who holds it and whether any place is open. */
export const PositionsList = ({ t, language, structure, ...rest }: ListProps): ReactNode => {
  const units = [...structure.facts.entries()];
  const unitName = (unitId: string): string =>
    textIn(structure.units.find((one) => one.node.unit.id === unitId)?.node.unit.name, language);
  return (
    <Table
      heads={[
        t('admin.org.positionTitle'),
        t('admin.org.list.where'),
        t('admin.org.grade'),
        t('admin.org.list.heldBy'),
        t('admin.org.list.status'),
        '',
        '',
      ]}
    >
      {structure.positions.map((position) => {
        const places = units.flatMap(([unitId, facts]) =>
          facts.positions
            .filter((one) => one.positionId === position.id)
            .map((one) => ({ unitId, ...one })),
        );
        const holders = structure.employments.filter(
          (one) => one.assignment?.positionId === position.id,
        );
        const open = places.reduce((sum, one) => sum + Math.max(0, one.approved - one.filled), 0);
        return (
          <tr key={position.id} className="border-t border-border">
            <Td strong>{textIn(position.title, language) || position.code}</Td>
            <Td>
              {places.length === 0 ? '—' : places.map((one) => unitName(one.unitId)).join(', ')}
            </Td>
            <Td>{position.grade ?? '—'}</Td>
            <Td>
              {holders.length === 0
                ? '—'
                : holders.map((one) => personName(one, language) ?? '—').join(', ')}
            </Td>
            <Td>
              {open > 0 ? (
                <Pill tone="waiting">
                  {t('admin.org.openCount').replace('{count}', String(open))}
                </Pill>
              ) : holders.length > 0 ? (
                <Pill tone="done">{t('admin.org.panel.filled')}</Pill>
              ) : (
                <Pill tone="neutral">{t('admin.org.list.notUsed')}</Pill>
              )}
            </Td>
            <PositionChange t={t} language={language} position={position} {...rest} />
            <PositionDelete t={t} structure={structure} position={position} {...rest} />
          </tr>
        );
      })}
    </Table>
  );
};

export const LevelsList = ({ t, language, structure, ...rest }: ListProps): ReactNode => (
  <Table
    heads={[
      t('admin.org.levelName'),
      t('admin.org.ordinal'),
      t('admin.org.list.units'),
      t('admin.org.carriesLegalEntity'),
      '',
    ]}
  >
    {[...structure.unitTypes]
      .sort((a, b) => a.ordinal - b.ordinal)
      .map((type) => (
        <tr key={type.id} className="border-t border-border">
          <Td strong>{textIn(type.name, language)}</Td>
          <Td>{type.ordinal}</Td>
          <Td>{structure.units.filter((one) => one.node.unit.unitTypeId === type.id).length}</Td>
          <Td>{type.carriesLegalEntity ? t('admin.org.list.yes') : t('admin.org.list.no')}</Td>
          <LevelDelete t={t} structure={structure} level={type} {...rest} />
        </tr>
      ))}
  </Table>
);

export const EntitiesList = ({ t, language, structure, ...rest }: ListProps): ReactNode => (
  <Table
    heads={[
      t('admin.org.registeredName'),
      t('admin.org.registrationNumber'),
      t('admin.org.country'),
      t('admin.org.currency'),
      t('admin.org.registeredUnit'),
      '',
    ]}
  >
    {structure.legalEntities.map((entity) => (
      <tr key={entity.id} className="border-t border-border">
        <Td strong>{textIn(entity.registeredName, language)}</Td>
        <Td>
          <bdi>{entity.registrationNumber}</bdi>
        </Td>
        <Td>{entity.countryCode}</Td>
        <Td>{entity.currencyCode}</Td>
        <Td>
          {textIn(
            structure.units.find((one) => one.node.unit.id === entity.unitId)?.node.unit.name,
            language,
          ) || '—'}
        </Td>
        <EntityDelete t={t} structure={structure} entity={entity} {...rest} />
      </tr>
    ))}
  </Table>
);

interface MenuEntry {
  readonly key: string;
  readonly href: string;
  readonly count?: number;
}

const MenuGroup = ({
  t,
  title,
  entries,
  current,
}: {
  readonly t: Translate;
  readonly title: string;
  readonly entries: readonly MenuEntry[];
  readonly current: string;
}): ReactNode => (
  <SideMenuGroup title={title}>
    {entries.map((entry) => (
      <SideMenuRow
        key={entry.key}
        href={entry.href}
        current={entry.key === current}
        {...(entry.count === undefined ? {} : { count: entry.count })}
      >
        {t(`admin.org.menu.${entry.key}`)}
      </SideMenuRow>
    ))}
  </SideMenuGroup>
);

/** The page's own menu, grouped as in the approved design. */
export const StructureMenu = ({
  t,
  language,
  structure,
  current,
}: ListProps & { readonly current: StructureView }): ReactNode => {
  const to = (view: StructureView): string => `/organization?view=${view}&lang=${language}`;
  return (
    <SideMenu label={t('admin.org.menu.label')}>
      <MenuGroup
        t={t}
        title={t('admin.org.menu.group.structure')}
        current={current}
        entries={[
          { key: 'chart', href: to('chart') },
          { key: 'departments', href: to('departments'), count: structure.units.length },
          { key: 'positions', href: to('positions'), count: structure.positions.length },
          { key: 'levels', href: to('levels'), count: structure.unitTypes.length },
        ]}
      />
      <MenuGroup
        t={t}
        title={t('admin.org.menu.group.company')}
        current={current}
        entries={[
          { key: 'entities', href: to('entities'), count: structure.legalEntities.length },
          { key: 'sites', href: to('sites') },
        ]}
      />
      <MenuGroup
        t={t}
        title={t('admin.org.menu.group.time')}
        current={current}
        entries={[
          { key: 'week', href: to('week') },
          { key: 'holidays', href: to('holidays') },
        ]}
      />
      <MenuGroup
        t={t}
        title={t('admin.org.menu.group.general')}
        current={current}
        entries={[{ key: 'general', href: to('general') }]}
      />
    </SideMenu>
  );
};
