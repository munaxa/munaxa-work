import type { ReactNode } from 'react';
import type {
  LegalEntityView,
  OrganizationUnitTypeView,
  PositionView,
} from '@work/organization/contracts';

import { ConfirmDelete } from '../shell/confirm-delete';
import type { Translate } from '../shell/locale';
import { holds, type SessionProfile } from '../shell/session-profile';
import { deleteLegalEntity, deleteLevel, deletePosition, deleteUnit } from './structure-actions';
import type { CompanyStructure, PlacedUnit } from './structure-data';

/**
 * The Delete button on each row of Departments, Positions, Levels and Legal entities (owner, 14 Dec
 * 2026). It is offered only when nothing uses the item any more, so deleting never leaves people
 * in a closed department, on a retired position or under a closed registration; otherwise the row
 * says "In use". When not every employment could be read, everything counts as in use. Every Delete
 * asks first.
 */

export interface DeleteProps {
  readonly t: Translate;
  readonly back?: string;
  readonly profile?: SessionProfile | undefined;
  readonly structure: CompanyStructure;
}

/** Every unit at or below this one. */
export const subtreeOf = (structure: CompanyStructure, unitId: string): readonly string[] => [
  unitId,
  ...structure.units
    .filter((one) => one.parentId === unitId)
    .flatMap((one) => subtreeOf(structure, one.node.unit.id)),
];

const peopleIn = (structure: CompanyStructure, unitIds: readonly string[]): number =>
  structure.employments.filter(
    (one) => one.assignment?.unitId !== undefined && unitIds.includes(one.assignment.unitId),
  ).length;

export const unitInUse = (structure: CompanyStructure, unit: PlacedUnit): boolean => {
  const id = unit.node.unit.id;
  return (
    !structure.employmentsComplete ||
    peopleIn(structure, [id]) > 0 ||
    structure.units.some((one) => one.parentId === id) ||
    structure.legalEntities.some((one) => one.unitId === id)
  );
};

export const positionInUse = (structure: CompanyStructure, position: PositionView): boolean =>
  !structure.employmentsComplete ||
  structure.employments.some((one) => one.assignment?.positionId === position.id);

export const levelInUse = (structure: CompanyStructure, level: OrganizationUnitTypeView): boolean =>
  structure.units.some((one) => one.node.unit.unitTypeId === level.id);

export const entityInUse = (structure: CompanyStructure, entity: LegalEntityView): boolean =>
  !structure.employmentsComplete || peopleIn(structure, subtreeOf(structure, entity.unitId)) > 0;

const Cell = ({
  t,
  back,
  profile,
  permission,
  inUse,
  children,
}: Omit<DeleteProps, 'structure'> & {
  readonly permission: string;
  readonly inUse: boolean;
  readonly children: (back: string) => ReactNode;
}): ReactNode => {
  if (back === undefined || !holds(profile, permission)) return <td className="px-4 py-3" />;
  return (
    <td className="px-4 py-3 text-end">
      {inUse ? (
        <span className="text-xs text-muted-foreground" title={t('admin.org.delete.inUseHint')}>
          {t('admin.org.delete.inUse')}
        </span>
      ) : (
        children(back)
      )}
    </td>
  );
};

const confirmLabels = (
  t: Translate,
  kind: 'unit' | 'position' | 'level' | 'entity',
): { label: string; title: string; message: string; confirm: string; cancel: string } => ({
  label: t('admin.org.delete.button'),
  title: t(`admin.org.delete.${kind}Title`),
  message: t(`admin.org.delete.${kind}Message`),
  confirm: t('admin.confirmDelete.yes'),
  cancel: t('admin.confirmDelete.cancel'),
});

export const UnitDelete = ({
  unit,
  ...props
}: DeleteProps & { readonly unit: PlacedUnit }): ReactNode => (
  <Cell {...props} permission="organization.unit.manage" inUse={unitInUse(props.structure, unit)}>
    {(back) => (
      <ConfirmDelete
        action={deleteUnit}
        fields={{
          back,
          unitId: unit.node.unit.id,
          expectedVersion: String(unit.node.unit.version),
        }}
        {...confirmLabels(props.t, 'unit')}
      />
    )}
  </Cell>
);

export const PositionDelete = ({
  position,
  ...props
}: DeleteProps & { readonly position: PositionView }): ReactNode => (
  <Cell
    {...props}
    permission="organization.position.manage"
    inUse={positionInUse(props.structure, position)}
  >
    {(back) => (
      <ConfirmDelete
        action={deletePosition}
        fields={{ back, positionId: position.id, expectedVersion: String(position.version) }}
        {...confirmLabels(props.t, 'position')}
      />
    )}
  </Cell>
);

export const LevelDelete = ({
  level,
  ...props
}: DeleteProps & { readonly level: OrganizationUnitTypeView }): ReactNode => (
  <Cell
    {...props}
    permission="organization.unit-type.manage"
    inUse={levelInUse(props.structure, level)}
  >
    {(back) => (
      <ConfirmDelete
        action={deleteLevel}
        fields={{ back, unitTypeId: level.id, expectedVersion: String(level.version) }}
        {...confirmLabels(props.t, 'level')}
      />
    )}
  </Cell>
);

export const EntityDelete = ({
  entity,
  ...props
}: DeleteProps & { readonly entity: LegalEntityView }): ReactNode => (
  <Cell
    {...props}
    permission="organization.legal-entity.manage"
    inUse={entityInUse(props.structure, entity)}
  >
    {(back) => (
      <ConfirmDelete
        action={deleteLegalEntity}
        fields={{ back, legalEntityId: entity.id, expectedVersion: String(entity.version) }}
        {...confirmLabels(props.t, 'entity')}
      />
    )}
  </Cell>
);
