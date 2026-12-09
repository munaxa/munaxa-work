import type { ReactNode } from 'react';
import type { AssetCategoryView, AssetCustodyView, AssetView } from '@work/assets/contracts';

import {
  BilingualInput,
  CheckboxInput,
  FieldRow,
  FormCard,
  InlineAction,
  SelectInput,
  TextInput,
  type Choice,
} from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { addAsset, addAssetCategory, handOverAsset, moveAsset, returnAsset } from './asset-actions';

/**
 * The forms HR uses on the asset screens (owner, 9 Dec 2026): add a kind of item, add an item,
 * hand it to an employee, take it back. Each is shown only to a person holding the permission its
 * write needs; the API checks again.
 */

interface FormProps {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

const nameOf = (category: AssetCategoryView, language: Language): string =>
  category.name[language] || category.name.en;

export const AddCategoryCard = ({ t, language, back }: FormProps): ReactNode => (
  <FormCard
    title={t('admin.assets.addCategory')}
    description={t('admin.assets.addCategoryLead')}
    action={addAssetCategory}
    back={back}
    submitLabel={t('admin.assets.saveCategory')}
  >
    <BilingualInput name="name" label={t('admin.assets.field.categoryName')} language={language} />
  </FormCard>
);

export const AddAssetCard = ({
  t,
  language,
  back,
  categories,
}: FormProps & { readonly categories: readonly AssetCategoryView[] }): ReactNode => {
  const choices: Choice[] = categories
    .filter((category) => category.active)
    .map((category) => ({ value: category.assetCategoryId, label: nameOf(category, language) }));
  return (
    <FormCard
      title={t('admin.assets.add')}
      description={
        choices.length === 0 ? t('admin.assets.addNeedsCategory') : t('admin.assets.addLead')
      }
      action={addAsset}
      back={back}
      submitLabel={t('admin.assets.save')}
    >
      <FieldRow>
        <SelectInput
          name="assetCategoryId"
          label={t('admin.assets.field.category')}
          choices={choices}
          required
        />
        <TextInput name="assetTag" label={t('admin.assets.field.tag')} required maxLength={64} />
      </FieldRow>
      <FieldRow>
        <TextInput name="serialNumber" label={t('admin.assets.field.serial')} maxLength={128} />
        <TextInput name="locationNote" label={t('admin.assets.field.location')} maxLength={200} />
      </FieldRow>
      <TextInput name="description" label={t('admin.assets.field.description')} maxLength={500} />
      <CheckboxInput name="ready" label={t('admin.assets.field.ready')} defaultChecked />
    </FormCard>
  );
};

const HandOverCard = ({
  t,
  back,
  asset,
  employees,
  today,
}: Omit<FormProps, 'language'> & {
  readonly asset: AssetView;
  readonly employees: readonly Choice[];
  readonly today: string;
}): ReactNode => (
  <FormCard
    title={t('admin.assets.handOver')}
    action={handOverAsset}
    back={back}
    submitLabel={t('admin.assets.handOverSubmit')}
  >
    <input type="hidden" name="assetId" value={asset.assetId} />
    <FieldRow>
      <SelectInput
        name="employmentId"
        label={t('admin.assets.field.employee')}
        choices={employees}
        required
      />
      <TextInput
        name="issuedOn"
        type="date"
        label={t('admin.assets.field.issuedOn')}
        defaultValue={today}
        required
      />
    </FieldRow>
    <TextInput name="issueNote" label={t('admin.assets.field.note')} maxLength={500} />
  </FormCard>
);

const ReturnCard = ({
  t,
  back,
  custody,
  today,
}: Omit<FormProps, 'language'> & {
  readonly custody: NonNullable<AssetCustodyView['current']>;
  readonly today: string;
}): ReactNode => (
  <FormCard
    title={t('admin.assets.giveBack')}
    action={returnAsset}
    back={back}
    submitLabel={t('admin.assets.giveBackSubmit')}
  >
    <input type="hidden" name="assetCustodyId" value={custody.assetCustodyId} />
    <input type="hidden" name="expectedVersion" value={String(custody.version)} />
    <FieldRow>
      <TextInput
        name="returnedOn"
        type="date"
        label={t('admin.assets.field.returnedOn')}
        defaultValue={today}
        required
      />
      <TextInput name="returnNote" label={t('admin.assets.field.note')} maxLength={500} />
    </FieldRow>
  </FormCard>
);

const StatusButtons = ({
  t,
  back,
  asset,
}: Omit<FormProps, 'language'> & { readonly asset: AssetView }): ReactNode => {
  const fields = { assetId: asset.assetId, expectedVersion: String(asset.version) };
  const next: readonly string[] =
    asset.status === 'registered' || asset.status === 'under_repair'
      ? ['available', 'retired']
      : asset.status === 'available'
        ? ['under_repair', 'retired']
        : [];
  return next.length === 0 ? null : (
    <div className="flex flex-wrap gap-2">
      {next.map((status) => (
        <InlineAction
          key={status}
          action={moveAsset}
          back={back}
          fields={{ ...fields, status }}
          label={t(`admin.assets.to.${status}`)}
          variant={status === 'available' ? 'default' : 'outline'}
        />
      ))}
    </div>
  );
};

/** What HR can do with this one item now. */
export const AssetActions = ({
  t,
  back,
  asset,
  custody,
  employees,
  today,
  canMove,
  canAssign,
  canReturn,
}: Omit<FormProps, 'language'> & {
  readonly asset: AssetView;
  readonly custody: AssetCustodyView | undefined;
  readonly employees: readonly Choice[];
  readonly today: string;
  readonly canMove: boolean;
  readonly canAssign: boolean;
  readonly canReturn: boolean;
}): ReactNode => {
  const current = custody?.current;
  return (
    <div className="flex flex-col gap-4">
      {canMove && current === undefined ? <StatusButtons t={t} back={back} asset={asset} /> : null}
      {canAssign && current === undefined && asset.status === 'available' ? (
        <HandOverCard t={t} back={back} asset={asset} employees={employees} today={today} />
      ) : null}
      {canReturn && current !== undefined ? (
        <ReturnCard t={t} back={back} custody={current} today={today} />
      ) : null}
    </div>
  );
};
