import type { EmploymentView } from '@work/employment/contracts';
import type {
  EstablishmentPostureView,
  LegalEntityView,
  OrganizationTree,
  OrganizationTreeNode,
  OrganizationUnitTypeView,
  PositionView,
  TenantSettingsView,
} from '@work/organization/contracts';

import { apiRead } from '../shell/api-request';
import { photoReferences } from '../shell/person-photos';

/**
 * Settings > Company structure (redesigned, owner 13 Dec 2026): what the org chart, the list pages
 * and the four figures need, read once.
 *
 * People per unit come from Employment (each employment's assignment in force on the date); the
 * budgeted number per position comes from Organization's establishment. Organization does not
 * count people itself, so "filled" is counted here from the employments the caller may read.
 *
 * A unit's **head** is derived, not stored: the person placed in the unit whose manager is not in
 * the same unit (the top of the unit's own reporting lines). When there are several, the one with
 * the most direct reports in the unit; when nobody is placed, there is no head.
 */

const PAGE_SIZE = 100;
const MAX_PAGES = 5;

interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total?: number;
}

const itemsOf = <TItem>(answer: Paged<TItem> | readonly TItem[] | undefined): readonly TItem[] =>
  answer === undefined ? [] : Array.isArray(answer) ? answer : (answer as Paged<TItem>).items;

interface Employments {
  readonly items: readonly EmploymentView[];
  /** Every employment was read: none failed, none past the pages read. */
  readonly complete: boolean;
}

const everyEmployment = async (asOf: string | undefined): Promise<Employments> => {
  const dated = asOf === undefined ? '' : `&asOf=${encodeURIComponent(asOf)}`;
  const first = await apiRead<Paged<EmploymentView>>(
    `/employments?page=1&size=${PAGE_SIZE}${dated}`,
  );
  const total = first?.total ?? 0;
  const pages = Math.min(MAX_PAGES, Math.ceil(total / PAGE_SIZE));
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pages - 1) }, (_, index) =>
      apiRead<Paged<EmploymentView>>(`/employments?page=${index + 2}&size=${PAGE_SIZE}${dated}`),
    ),
  );
  const read = [first, ...rest];
  const all = read.flatMap((page) => itemsOf(page));
  return {
    items: all.filter((one) => one.status !== 'ended'),
    complete: first?.total !== undefined && !read.includes(undefined) && all.length >= first.total,
  };
};

/** Every unit of the tree, depth first, with its parent. */
export interface PlacedUnit {
  readonly node: OrganizationTreeNode;
  readonly parentId: string | undefined;
  readonly depth: number;
}

export const flatten = (
  nodes: readonly OrganizationTreeNode[],
  parentId?: string,
  depth = 0,
): readonly PlacedUnit[] =>
  nodes.flatMap((node) => [
    { node, parentId, depth },
    ...flatten(node.children, node.unit.id, depth + 1),
  ]);

/** One position budgeted in a unit, and how many hold it there. */
export interface UnitPosition {
  readonly positionId: string;
  readonly approved: number;
  readonly filled: number;
}

export interface UnitFacts {
  readonly people: readonly EmploymentView[];
  readonly head: EmploymentView | undefined;
  readonly positions: readonly UnitPosition[];
  readonly open: number;
}

export interface CompanyStructure {
  readonly tree: OrganizationTree | undefined;
  readonly units: readonly PlacedUnit[];
  readonly unitTypes: readonly OrganizationUnitTypeView[];
  readonly legalEntities: readonly LegalEntityView[];
  readonly settings: TenantSettingsView | undefined;
  readonly positions: readonly PositionView[];
  readonly employments: readonly EmploymentView[];
  /**
   * Whether every employment was read. When not (a failed read, no right to read them, or more than
   * the pages read), nothing may be called unused, so the page offers no Delete (review L-3).
   */
  readonly employmentsComplete: boolean;
  readonly facts: ReadonlyMap<string, UnitFacts>;
  /** Person to People's picture reference, for the faces on the chart (owner test 16 Dec 2026). */
  readonly photos?: ReadonlyMap<string, string>;
}

/** The person at the top of a unit's own reporting lines, if anybody is placed there. */
export const headOf = (people: readonly EmploymentView[]): EmploymentView | undefined => {
  const inUnit = new Set(people.map((one) => one.employmentId));
  const reports = (id: string): number =>
    people.filter((one) => one.managerEmploymentId === id).length;
  const tops = people.filter(
    (one) => one.managerEmploymentId === undefined || !inUnit.has(one.managerEmploymentId),
  );
  return [...tops].sort((a, b) => reports(b.employmentId) - reports(a.employmentId))[0];
};

const positionsIn = (
  people: readonly EmploymentView[],
  postures: readonly EstablishmentPostureView[],
): readonly UnitPosition[] => {
  const filled = (positionId: string): number =>
    people.filter((one) => one.assignment?.positionId === positionId).length;
  const budgeted = postures.map((posture) => ({
    positionId: posture.positionId,
    approved: posture.approved,
    filled: filled(posture.positionId),
  }));
  const held = [...new Set(people.map((one) => one.assignment?.positionId))]
    .filter((id): id is string => id !== undefined)
    .filter((id) => !budgeted.some((one) => one.positionId === id))
    .map((positionId) => ({
      positionId,
      approved: filled(positionId),
      filled: filled(positionId),
    }));
  return [...budgeted, ...held];
};

export const factsOf = (
  people: readonly EmploymentView[],
  postures: readonly EstablishmentPostureView[],
): UnitFacts => {
  const positions = positionsIn(people, postures);
  return {
    people,
    head: headOf(people),
    positions,
    open: positions.reduce((sum, one) => sum + Math.max(0, one.approved - one.filled), 0),
  };
};

/** A deleted item is closed, never erased (owner, 14 Dec 2026): the pages leave it out. */
const open = <TItem extends { readonly status: string }>(
  items: readonly TItem[],
): readonly TItem[] => items.filter((one) => one.status !== 'closed');

const openNodes = (nodes: readonly OrganizationTreeNode[]): readonly OrganizationTreeNode[] =>
  nodes
    .filter((one) => one.unit.status !== 'closed')
    .map((one) => ({ ...one, children: openNodes(one.children) }));

export const loadStructure = async (asOf?: string): Promise<CompanyStructure> => {
  const query = asOf === undefined ? '' : `?asOf=${encodeURIComponent(asOf)}`;
  const [tree, unitTypes, legalEntities, settings, positions, everyone, photos] = await Promise.all(
    [
      apiRead<OrganizationTree>(`/organization/hierarchy${query}`),
      apiRead<readonly OrganizationUnitTypeView[]>('/organization/unit-types'),
      apiRead<readonly LegalEntityView[]>('/organization/legal-entities'),
      apiRead<TenantSettingsView>('/organization/tenant-settings'),
      apiRead<Paged<PositionView>>(`/organization/positions?page=1&size=${PAGE_SIZE}`),
      everyEmployment(asOf),
      photoReferences(),
    ],
  );
  const employments = everyone.items;
  const openTree = tree === undefined ? undefined : { ...tree, roots: openNodes(tree.roots) };
  const units = flatten(openTree?.roots ?? []);
  const postures = await Promise.all(
    units.map((one) =>
      apiRead<readonly EstablishmentPostureView[]>(
        `/organization/units/${one.node.unit.id}/establishment${query}`,
      ),
    ),
  );
  const facts = new Map(
    units.map((one, index) => [
      one.node.unit.id,
      factsOf(
        employments.filter((person) => person.assignment?.unitId === one.node.unit.id),
        postures[index] ?? [],
      ),
    ]),
  );
  return {
    tree: openTree,
    units,
    unitTypes: open(unitTypes ?? []),
    legalEntities: open(legalEntities ?? []),
    settings,
    positions: open(itemsOf(positions)),
    employments,
    employmentsComplete: everyone.complete,
    facts,
    photos,
  };
};

/** The legal entity that governs a unit: its own, or the nearest one above it. */
export const governingEntity = (
  structure: CompanyStructure,
  unitId: string,
): LegalEntityView | undefined => {
  const own = structure.legalEntities.find((one) => one.unitId === unitId);
  if (own !== undefined) return own;
  const parentId = structure.units.find((one) => one.node.unit.id === unitId)?.parentId;
  return parentId === undefined ? undefined : governingEntity(structure, parentId);
};
