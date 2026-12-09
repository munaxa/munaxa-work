import type { ReactNode } from 'react';
import type { DocumentTypeView } from '@work/documents/contracts';

import {
  BilingualInput,
  CheckboxInput,
  FieldRow,
  FormCard,
  SelectInput,
  TextInput,
  type Choice,
} from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { addDocumentType, uploadDocument } from './document-actions';
import { ACCEPTED_TYPES } from './document-upload';

/**
 * HR's document forms (owner, 9 Dec 2026): add a kind of document, then file one with its file for
 * the company or for an employee. Shown only to a person who may manage documents.
 */

interface FormProps {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

export const AddDocumentTypeCard = ({ t, language, back }: FormProps): ReactNode => (
  <FormCard
    title={t('admin.documents.addType')}
    description={t('admin.documents.addTypeLead')}
    action={addDocumentType}
    back={back}
    submitLabel={t('admin.documents.saveType')}
  >
    <BilingualInput name="name" label={t('admin.documents.field.typeName')} language={language} />
    <SelectInput
      name="for"
      label={t('admin.documents.field.for')}
      choices={[
        { value: 'employee', label: t('admin.documents.for.employee') },
        { value: 'company', label: t('admin.documents.for.company') },
      ]}
      defaultValue="employee"
      required
    />
    <CheckboxInput name="expires" label={t('admin.documents.field.expires')} />
    <CheckboxInput name="employeeVisible" label={t('admin.documents.field.employeeVisible')} />
    <CheckboxInput name="confidential" label={t('admin.documents.field.confidential')} />
  </FormCard>
);

/** The kinds of document for the owner picked: company kinds and employee kinds, marked. */
const typeChoices = (
  t: Translate,
  language: Language,
  types: readonly DocumentTypeView[],
): Choice[] =>
  types
    .filter((type) => type.active)
    .flatMap((type) => {
      const name = type.name[language] || type.name.en;
      const forCompany = type.ownerTypes.includes('legal_entity');
      const forEmployee = type.ownerTypes.includes('employment');
      return forCompany || forEmployee
        ? [
            {
              value: type.documentTypeId,
              label: `${name} · ${t(forCompany ? 'admin.documents.for.company' : 'admin.documents.for.employee')}`,
            },
          ]
        : [];
    });

export const UploadDocumentCard = ({
  t,
  language,
  back,
  types,
  companies,
  employees,
}: FormProps & {
  readonly types: readonly DocumentTypeView[];
  /** Legal entities, as `company:<id>`. */
  readonly companies: readonly Choice[];
  /** Jobs, as `employee:<id>`. */
  readonly employees: readonly Choice[];
}): ReactNode => {
  const kinds = typeChoices(t, language, types);
  return (
    <FormCard
      title={t('admin.documents.upload')}
      description={
        kinds.length === 0 ? t('admin.documents.uploadNeedsType') : t('admin.documents.uploadLead')
      }
      action={uploadDocument}
      back={back}
      submitLabel={t('admin.documents.uploadSubmit')}
    >
      <FieldRow>
        <SelectInput
          name="owner"
          label={t('admin.documents.field.owner')}
          choices={[...companies, ...employees]}
          required
        />
        <SelectInput
          name="documentTypeId"
          label={t('admin.documents.field.type')}
          choices={kinds}
          required
        />
      </FieldRow>
      <BilingualInput name="title" label={t('admin.documents.field.title')} language={language} />
      <FieldRow>
        <TextInput name="issueDate" type="date" label={t('admin.documents.field.issueDate')} />
        <TextInput name="expiryDate" type="date" label={t('admin.documents.field.expiryDate')} />
      </FieldRow>
      <input
        type="file"
        name="file"
        accept={ACCEPTED_TYPES.join(',')}
        required
        aria-label={t('admin.documents.field.file')}
        className="text-sm file:me-3 file:rounded-md file:border file:border-border file:bg-card file:px-3 file:py-1.5 file:text-sm"
      />
      <p className="text-xs text-muted-foreground">{t('admin.documents.field.fileHint')}</p>
    </FormCard>
  );
};
