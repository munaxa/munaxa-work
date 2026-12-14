import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { EmploymentView } from '@work/employment/contracts';
import type { OrganizationTreeNode, OrganizationUnitView } from '@work/organization/contracts';

import { translator } from '../shell/locale';
import { OrgChart } from './chart';
import { factsOf, flatten, headOf, type CompanyStructure } from './structure-data';
import { UnitPanel } from './structure-panel';

const t = translator('en');

const person = (id: string, name: string, manager?: string, position?: string): EmploymentView =>
  ({
    employmentId: id,
    personName: { en: name, ar: name },
    status: 'active',
    assignment: { unitId: 'finance', ...(position === undefined ? {} : { positionId: position }) },
    ...(manager === undefined ? {} : { managerEmploymentId: manager }),
  }) as unknown as EmploymentView;

const unit = (id: string, name: string): OrganizationUnitView =>
  ({
    id,
    unitTypeId: 'dept',
    code: id.toUpperCase(),
    name: { en: name, ar: name },
    status: 'active',
    version: 1,
  }) as unknown as OrganizationUnitView;

describe('Company structure (owner, 13 Dec 2026)', () => {
  const reem = person('reem', 'Reem Haddadin', 'tamer', 'manager');
  const ali = person('ali', 'Ali Saleh', 'reem', 'accountant');
  const sara = person('sara', 'Sara Odeh', 'reem', 'accountant');

  it('takes the head of a unit from the top of its own reporting lines', () => {
    expect(headOf([ali, reem, sara])?.employmentId).toBe('reem');
    expect(headOf([])).toBeUndefined();
  });

  it('counts open places from the budget and the people who hold the position', () => {
    const facts = factsOf(
      [reem, ali, sara],
      [
        {
          positionId: 'accountant',
          unitId: 'finance',
          asOf: new Date(),
          approved: 3,
          filled: 0,
          vacant: 3,
        },
      ],
    );
    expect(facts.open).toBe(1);
    expect(facts.positions.find((one) => one.positionId === 'manager')?.filled).toBe(1);
  });

  it('draws a box per unit with its head, and opens the chosen one beside the chart', () => {
    const tree: OrganizationTreeNode = {
      unit: unit('group', 'Munaxa Group'),
      children: [{ unit: unit('finance', 'Finance'), children: [] }],
    };
    const structure: CompanyStructure = {
      tree: { asOf: new Date(), roots: [tree], unplacedUnitIds: [] },
      units: flatten([tree]),
      unitTypes: [],
      legalEntities: [],
      settings: undefined,
      positions: [],
      employments: [reem, ali, sara],
      employmentsComplete: true,
      facts: new Map([
        ['group', factsOf([], [])],
        ['finance', factsOf([reem, ali, sara], [])],
      ]),
    };
    const chart = renderToStaticMarkup(
      <OrgChart t={t} language="en" structure={structure} selected="finance" asOf={undefined} />,
    );
    expect(chart).toContain('Reem Haddadin');
    expect(chart).toContain('3 people');
    expect(chart).toContain('aria-current="true"');

    const panel = renderToStaticMarkup(
      <UnitPanel
        t={t}
        language="en"
        back="/organization"
        structure={structure}
        unitId="finance"
        canRename={false}
        canBudget={false}
        canApproveBudget={false}
        canAddUnit={false}
      />,
    );
    expect(panel).toContain('Finance');
    expect(panel).toContain('under Munaxa Group');
  });
});
