import type { ReactNode } from 'react';

import {
  BilingualInput,
  CheckboxInput,
  FieldRow,
  FormCard,
  SelectInput,
  TextInput,
} from '../shell/form-kit';
import type { Translate } from '../shell/locale';
import { today } from '../shell/page-context';
import { personName } from './chart';
import { textIn, type Language } from './locale';
import { budgetPosition, renameUnit } from './structure-actions';
import { governingEntity, type CompanyStructure } from './structure-data';

/**
 * The side panel beside the org chart (owner, 13 Dec 2026): the chosen unit's head, people, code,
 * legal entity and positions (filled or open), with "+ Sub-unit", "+ Position" and "Change".
 * Changes keep history: Organization records each one from a date and deletes nothing.
 */

export interface PanelProps {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly structure: CompanyStructure;
  readonly unitId: string;
  readonly canRename: boolean;
  readonly canBudget: boolean;
  readonly canApproveBudget: boolean;
  readonly canAddUnit: boolean;
}

const Line = ({
  label,
  value,
}: {
  readonly label: string;
  readonly value: ReactNode;
}): ReactNode => (
  <div className="flex justify-between gap-3 border-b border-border py-2 text-sm">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="text-end font-medium">{value}</dd>
  </div>
);

const Positions = ({ t, language, structure, unitId }: PanelProps): ReactNode => {
  const rows = structure.facts.get(unitId)?.positions ?? [];
  const titleOf = (positionId: string): string =>
    textIn(structure.positions.find((one) => one.id === positionId)?.title, language) || '—';
  return (
    <div className="flex flex-col gap-1">
      <h3 className="pt-2 text-sm font-semibold">{t('admin.org.panel.positions')}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('admin.org.panel.noPositions')}</p>
      ) : (
        <ul className="flex flex-col">
          {rows.map((row) => {
            const open = Math.max(0, row.approved - row.filled);
            return (
              <li
                key={row.positionId}
                className="flex justify-between gap-3 border-b border-border py-2 text-sm"
              >
                <span>
                  {titleOf(row.positionId)}
                  {row.approved > 1 ? ` ×${row.approved}` : ''}
                </span>
                <span
                  className={
                    open > 0 ? 'font-semibold text-[#9a5b00]' : 'font-semibold text-[#2f6b3a]'
                  }
                >
                  {open > 0
                    ? t('admin.org.openCount').replace('{count}', String(open))
                    : t('admin.org.panel.filled')}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

const RenameForm = ({ t, language, back, structure, unitId }: PanelProps): ReactNode => {
  const unit = structure.units.find((one) => one.node.unit.id === unitId)?.node.unit;
  if (unit === undefined) return null;
  return (
    <FormCard
      title={t('admin.org.panel.change')}
      action={renameUnit}
      back={back}
      submitLabel={t('admin.org.panel.save')}
    >
      <input type="hidden" name="unitId" value={unit.id} />
      <input type="hidden" name="expectedVersion" value={String(unit.version)} />
      <BilingualInput
        name="name"
        label={t('admin.org.unitName')}
        language={language}
        defaultValue={unit.name}
      />
    </FormCard>
  );
};

const BudgetForm = ({
  t,
  language,
  back,
  structure,
  unitId,
  canApproveBudget,
}: PanelProps): ReactNode => (
  <FormCard
    title={t('admin.org.panel.addPosition')}
    description={t('admin.org.panel.addPositionLead')}
    action={budgetPosition}
    back={back}
    submitLabel={t('admin.org.panel.addPositionSubmit')}
  >
    <input type="hidden" name="unitId" value={unitId} />
    <SelectInput
      name="positionId"
      label={t('admin.org.panel.position')}
      required
      placeholder={t('admin.form.choose')}
      choices={structure.positions
        .filter((one) => one.status !== 'closed')
        .map((one) => ({ value: one.id, label: textIn(one.title, language) || one.code }))}
    />
    <FieldRow>
      <TextInput
        name="budgetedHeadcount"
        type="number"
        label={t('admin.org.panel.howMany')}
        defaultValue="1"
        required
      />
      <TextInput
        name="effectiveFrom"
        type="date"
        label={t('admin.form.effectiveFrom')}
        defaultValue={today()}
        required
      />
    </FieldRow>
    {canApproveBudget ? (
      <CheckboxInput name="approve" label={t('admin.org.panel.approveNow')} defaultChecked />
    ) : null}
  </FormCard>
);

const Facts = ({ t, language, structure, unitId }: PanelProps): ReactNode => {
  const facts = structure.facts.get(unitId);
  const code = structure.units.find((one) => one.node.unit.id === unitId)?.node.unit.code ?? '—';
  const entity = governingEntity(structure, unitId);
  return (
    <dl>
      <Line
        label={t('admin.org.panel.head')}
        value={personName(facts?.head, language) ?? t('admin.org.noHead')}
      />
      <Line label={t('admin.org.panel.people')} value={facts?.people.length ?? 0} />
      <Line label={t('admin.form.code')} value={<bdi>{code}</bdi>} />
      <Line
        label={t('admin.org.panel.entity')}
        value={entity === undefined ? '—' : textIn(entity.registeredName, language)}
      />
    </dl>
  );
};

const Changes = (props: PanelProps): ReactNode => (
  <>
    {props.canAddUnit ? (
      <a
        href={`/organization?view=departments&lang=${props.language}#add`}
        className="w-fit rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:border-[#b8457a]"
      >
        {props.t('admin.org.panel.addSubUnit')}
      </a>
    ) : null}
    {props.canBudget ? <BudgetForm {...props} /> : null}
    {props.canRename ? <RenameForm {...props} /> : null}
  </>
);

export const UnitPanel = (props: PanelProps): ReactNode => {
  const { t, language, structure, unitId } = props;
  const placed = structure.units.find((one) => one.node.unit.id === unitId);
  if (placed === undefined) return null;
  const { unit } = placed.node;
  const parent = structure.units.find((one) => one.node.unit.id === placed.parentId)?.node.unit;
  const type = structure.unitTypes.find((one) => one.id === unit.unitTypeId);
  return (
    <aside
      id="unit"
      aria-label={textIn(unit.name, language)}
      className="flex scroll-mt-24 flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm"
    >
      <p className="text-xs text-muted-foreground">
        {textIn(type?.name, language)}
        {parent === undefined
          ? ''
          : ` · ${t('admin.org.panel.under').replace('{name}', textIn(parent.name, language))}`}
      </p>
      <h2 className="text-xl font-semibold">{textIn(unit.name, language)}</h2>
      <Facts {...props} />
      <Positions {...props} />
      <Changes {...props} />
      <p className="text-xs text-muted-foreground">{t('admin.org.panel.history')}</p>
    </aside>
  );
};
