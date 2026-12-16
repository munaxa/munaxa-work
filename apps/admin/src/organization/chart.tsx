import type { ReactNode } from 'react';
import type { EmploymentView } from '@work/employment/contracts';
import type { OrganizationTreeNode } from '@work/organization/contracts';

import type { Translate } from '../shell/locale';
import { PersonAvatar } from '../shell/person-avatar';
import { StatRow } from '../shell/stat-board';
import { textIn, type Language } from './locale';
import type { CompanyStructure, UnitFacts } from './structure-data';

/**
 * Settings > Company structure (owner, 13 Dec 2026): a live org chart, one box per unit with its
 * head, people and open positions; clicking a box opens its details beside the chart.
 *
 * The chart is still a nested list underneath (each level a row of boxes), so a screen reader
 * announces it as a hierarchy and it mirrors under RTL with logical properties only.
 */

export interface ChartProps {
  readonly t: Translate;
  readonly language: Language;
  readonly structure: CompanyStructure;
  readonly selected: string | undefined;
  readonly asOf: string | undefined;
}

export const personName = (
  person: EmploymentView | undefined,
  language: Language,
): string | undefined =>
  person?.personName === undefined ? undefined : textIn(person.personName, language) || undefined;

const initials = (name: string | undefined): string =>
  name === undefined
    ? '—'
    : name
        .split(/\s+/u)
        .filter((part) => part !== '')
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('');

export const Avatar = ({ name }: { readonly name: string | undefined }): ReactNode => (
  <span
    aria-hidden="true"
    className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[#f3e3ea] text-[10px] font-bold text-[#3b0d22]"
  >
    {initials(name)}
  </span>
);

/** The unit head's picture, or initials; a dash when nobody heads the unit. */
const HeadAvatar = ({
  head,
  name,
  photos,
}: {
  readonly head: EmploymentView | undefined;
  readonly name: string | undefined;
  readonly photos: ReadonlyMap<string, string> | undefined;
}): ReactNode =>
  head === undefined || name === undefined ? (
    <Avatar name={name} />
  ) : (
    <PersonAvatar
      personId={head.personId}
      photoReference={photos?.get(head.personId)}
      name={name}
      size="xs"
      tone="rose"
    />
  );

export const StructureFigures = ({
  t,
  language,
  structure,
}: Omit<ChartProps, 'selected' | 'asOf'>): ReactNode => {
  const placed = structure.employments.filter((one) => one.assignment !== undefined).length;
  const open = [...structure.facts.values()].reduce((sum, one) => sum + one.open, 0);
  return (
    <StatRow
      figures={[
        { key: 'placed', label: t('admin.org.board.placed'), value: placed },
        {
          key: 'units',
          label: t('admin.org.board.units'),
          value: structure.units.length,
          href: `/organization?view=departments&lang=${language}`,
        },
        {
          key: 'open',
          label: t('admin.org.board.open'),
          value: open,
          href: `/organization?view=positions&lang=${language}`,
        },
        {
          key: 'unplaced',
          label: t('admin.org.board.unplaced'),
          value: structure.employments.length - placed,
        },
      ]}
    />
  );
};

const typeName = (structure: CompanyStructure, unitTypeId: string, language: Language): string =>
  textIn(structure.unitTypes.find((one) => one.id === unitTypeId)?.name, language);

const openLine = (t: Translate, facts: UnitFacts | undefined): string =>
  facts === undefined || facts.open === 0
    ? t('admin.org.allFilled')
    : t('admin.org.openCount').replace('{count}', String(facts.open));

const hrefFor = (language: Language, unitId: string, asOf: string | undefined): string =>
  `/organization?lang=${language}&unit=${unitId}${asOf === undefined ? '' : `&asOf=${asOf}`}#unit`;

const UnitBox = ({
  t,
  language,
  structure,
  selected,
  asOf,
  node,
  top,
}: ChartProps & { readonly node: OrganizationTreeNode; readonly top: boolean }): ReactNode => {
  const facts = structure.facts.get(node.unit.id);
  const headJob = facts?.head;
  const head = personName(headJob, language);
  const chosen = selected === node.unit.id;
  const tone = top
    ? 'bg-[#3b0d22] text-white border-[#3b0d22]'
    : chosen
      ? 'bg-white border-[#b8457a] border-2'
      : 'bg-white border-[#e6dfe3]';
  return (
    <a
      href={hrefFor(language, node.unit.id, asOf)}
      aria-current={chosen ? 'true' : undefined}
      className={`flex w-52 flex-col gap-1.5 rounded-xl border px-4 py-3 text-start shadow-sm hover:border-[#b8457a] ${tone}`}
    >
      <span className="text-[11px] font-semibold tracking-wide uppercase opacity-70">
        {typeName(structure, node.unit.unitTypeId, language)}
      </span>
      <span className="font-semibold">{textIn(node.unit.name, language)}</span>
      <span className="flex items-center gap-2 text-sm">
        <HeadAvatar head={headJob} name={head} photos={structure.photos} />
        {head ?? t('admin.org.noHead')}
      </span>
      <span className="flex justify-between gap-2 text-xs opacity-80">
        <span>{t('admin.org.people').replace('{count}', String(facts?.people.length ?? 0))}</span>
        <span>{openLine(t, facts)}</span>
      </span>
    </a>
  );
};

const Branch = (
  props: ChartProps & { readonly nodes: readonly OrganizationTreeNode[] },
): ReactNode => {
  const { nodes, ...chart } = props;
  return (
    <ul className="flex flex-wrap justify-center gap-6">
      {nodes.map((node) => (
        <li key={node.unit.id} className="flex flex-col items-center gap-6">
          <UnitBox {...chart} node={node} top={false} />
          {node.children.length === 0 ? null : (
            <div className="border-t border-[#d9c9d0] pt-6">
              <Branch {...chart} nodes={node.children} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
};

/** The chart: the top units as dark boxes, everything under them in rows. */
export const OrgChart = (props: ChartProps): ReactNode => {
  const roots = props.structure.tree?.roots ?? [];
  if (roots.length === 0) {
    return <p className="text-sm text-muted-foreground">{props.t('admin.org.noStructure')}</p>;
  }
  return (
    <ul aria-label={props.t('admin.org.chart')} className="flex flex-col items-center gap-6">
      {roots.map((root) => (
        <li key={root.unit.id} className="flex flex-col items-center gap-6">
          <UnitBox {...props} node={root} top />
          {root.children.length === 0 ? null : (
            <div className="border-t border-[#d9c9d0] pt-6">
              <Branch {...props} nodes={root.children} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
};
