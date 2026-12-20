import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';

import { FieldRow, SelectInput, TextInput } from '../shell/form-kit';
import { PanelCancel, SidePanel } from '../shell/side-panel';

import { definePayItem } from './setup-actions';

type Translate = (key: string) => string;

/** The kinds the panel offers, monthly first, each with how tax and Social Security treat it. */
export const PAY_ITEM_CHOICES = [
  'jo.fixed_allowance',
  'jo.site_allowance',
  'jo.variable_bonus',
  'jo.annual_grant',
] as const;

/**
 * "+ Add a pay item" (owner test 20 Dec 2026): name in both languages and what it is. The code the
 * server needs is made from the name and never shown.
 */
export const AddPayItem = ({
  t,
  back,
}: {
  readonly t: Translate;
  readonly back: string;
}): ReactNode => (
  <SidePanel
    label={`+ ${t('admin.payItem.add')}`}
    title={t('admin.payItem.add')}
    variant="default"
    closeLabel={t('admin.confirmDelete.cancel')}
  >
    <form action={definePayItem} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <FieldRow>
        <TextInput name="nameEn" label={t('admin.allowance.nameEn')} dir="ltr" required />
        <TextInput name="nameAr" label={t('admin.allowance.nameAr')} dir="rtl" required />
      </FieldRow>
      <SelectInput
        name="treatment"
        label={t('admin.payItem.what')}
        hint={t('admin.payItem.whatHint')}
        choices={PAY_ITEM_CHOICES.map((value) => ({
          value,
          label: t(`admin.payItem.kinds.${value.replace('.', '_')}`),
        }))}
        required
        defaultValue="jo.fixed_allowance"
      />
      <div className="flex flex-wrap justify-end gap-2">
        <PanelCancel label={t('admin.confirmDelete.cancel')} />
        <Button type="submit" size="sm">
          {t('admin.payItem.save')}
        </Button>
      </div>
    </form>
  </SidePanel>
);
