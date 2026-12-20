import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { PayrollGroupView } from '@work/payroll/contracts';

import { PAY_CURRENCIES } from '../compensation/setup-forms';
import { BilingualInput, SelectInput, type Choice } from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';
import { PanelCancel, SidePanel } from '../shell/side-panel';

import { renameGroup } from './group-actions';
import type { Language, Translate } from './locale';
import { defineGroup } from './setup-actions';

/**
 * Settings › Pay › Pay groups (owner test 20 Dec 2026: "I can't add or edit a pay group"). The add
 * form used to show only while the company had no group at all; now "+ Add a pay group" is always
 * there, and each group has "Change" for its name. Its pay frequency, currency and company stay as
 * defined: months and runs were opened on them.
 */

const MANAGE = 'payroll.manage';
const CELL = 'px-3 py-2.5 text-start align-middle';

const Buttons = ({ t, submit }: { readonly t: Translate; readonly submit: string }) => (
  <div className="flex flex-wrap justify-end gap-2">
    <PanelCancel label={t('admin.confirmDelete.cancel')} />
    <Button type="submit" size="sm">
      {submit}
    </Button>
  </div>
);

const AddGroup = ({
  t,
  language,
  legalEntities,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly legalEntities: readonly Choice[];
  readonly back: string;
}): ReactNode => (
  <SidePanel
    label={`+ ${t('admin.payGroup.add')}`}
    title={t('admin.payGroup.add')}
    variant="default"
    closeLabel={t('admin.confirmDelete.cancel')}
  >
    <form action={defineGroup} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <BilingualInput name="name" label={t('admin.payrollGroup.name')} language={language} />
      <SelectInput
        name="legalEntityId"
        label={t('admin.payrollGroup.legalEntity')}
        hint={legalEntities.length === 0 ? t('admin.payrollGroup.noLegalEntity') : undefined}
        choices={legalEntities}
        defaultValue={legalEntities[0]?.value ?? ''}
        required
      />
      <SelectInput
        name="currencyCode"
        label={t('admin.paySetup.currency')}
        choices={PAY_CURRENCIES.map((code) => ({ value: code, label: code }))}
        defaultValue="JOD"
        required
      />
      <p className="text-xs text-muted-foreground">{t('admin.payGroup.addNote')}</p>
      <Buttons t={t} submit={t('admin.payrollGroup.submit')} />
    </form>
  </SidePanel>
);

const ChangeGroup = ({
  t,
  language,
  group,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly group: PayrollGroupView;
  readonly back: string;
}): ReactNode => (
  <SidePanel
    label={t('admin.payGroup.change')}
    title={`${t('admin.payGroup.change')}: ${group.name['en'] ?? group.code}`}
    variant="default"
    closeLabel={t('admin.confirmDelete.cancel')}
  >
    <form action={renameGroup} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="payrollGroupId" value={group.payrollGroupId} />
      <input type="hidden" name="version" value={String(group.version)} />
      <BilingualInput
        name="name"
        label={t('admin.payrollGroup.name')}
        language={language}
        defaultValue={{ en: group.name['en'] ?? '', ar: group.name['ar'] ?? '' }}
      />
      <p className="text-xs text-muted-foreground">{t('admin.payGroup.changeNote')}</p>
      <Buttons t={t} submit={t('admin.payGroup.save')} />
    </form>
  </SidePanel>
);

export const PayGroups = ({
  t,
  language,
  groups,
  legalEntities,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly groups: readonly PayrollGroupView[];
  readonly legalEntities: readonly Choice[];
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  const back = `/payroll?view=setup&part=groups&lang=${language}`;
  const canChange = holds(profile, MANAGE);
  return (
    <section className="work-panel flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold">
          {t('admin.paySettings.part.groups.title')}
        </h2>
        {canChange ? <AddGroup {...{ t, language, legalEntities, back }} /> : null}
      </div>
      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('admin.payGroup.none')}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[36rem] border-collapse text-sm">
            <thead className="bg-muted/60 text-xs font-semibold text-muted-foreground uppercase">
              <tr>
                {(['name', 'frequency', 'currency'] as const).map((column) => (
                  <th key={column} scope="col" className={CELL}>
                    {t(`admin.payGroup.column.${column}`)}
                  </th>
                ))}
                <th scope="col" className={CELL} />
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <tr key={group.payrollGroupId} className="border-t border-border">
                  <td className={`${CELL} font-semibold`}>
                    {group.name[language] ?? group.name['en'] ?? group.code}
                  </td>
                  <td className={CELL}>{t(`admin.payGroup.frequency.${group.payFrequency}`)}</td>
                  <td className={CELL}>
                    <bdi>{group.permittedCurrencies.join(', ')}</bdi>
                  </td>
                  <td className={`${CELL} text-end`}>
                    {canChange ? <ChangeGroup {...{ t, language, group, back }} /> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
