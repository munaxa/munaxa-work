import type { ReactNode } from 'react';
import { Field, Textarea } from '@munaxa/ui';

import {
  BilingualInput,
  CheckboxInput,
  FieldRow,
  SelectInput,
  type Choice,
} from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { CATEGORIES, PLACEHOLDERS } from './letter-text';

/**
 * HR's "New letter" fields (owner, 9 Dec 2026): what the letter is called, what kind it is, who
 * may ask for it, and its text in English and Arabic with the placeholders the API fills in.
 */

const EXAMPLE = {
  en: 'To whom it may concern,\n\nThis is to certify that {{ person.fullName }}, employee number {{ employment.employmentNumber }}, has worked at {{ organization.legalName }} since {{ employment.startDate }}.\n\nThis letter was issued at the employee’s request.',
  ar: 'إلى من يهمه الأمر،\n\nنشهد بأن {{ person.fullNameAr }}، الرقم الوظيفي {{ employment.employmentNumber }}، يعمل لدى {{ organization.legalNameAr }} منذ {{ employment.startDate }}.\n\nأعطيت هذه الشهادة بناءً على طلبه.',
};

const BodyField = ({
  label,
  language,
}: {
  readonly label: string;
  readonly language: Language;
}): ReactNode => (
  <Field label={label} required>
    <Textarea
      name={`body.${language}`}
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      lang={language}
      required
      maxLength={8000}
      rows={9}
      defaultValue={EXAMPLE[language]}
    />
  </Field>
);

export const LetterFields = ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const categories: Choice[] = CATEGORIES.map((value) => ({
    value,
    label: t(`admin.letters.category.${value}`),
  }));
  return (
    <>
      <input type="hidden" name="lang" value={language} />
      <BilingualInput name="name" label={t('admin.letters.field.name')} language={language} />
      <FieldRow>
        <SelectInput
          name="category"
          label={t('admin.letters.field.category')}
          choices={categories}
          defaultValue="employment"
          required
        />
      </FieldRow>
      <CheckboxInput
        name="employeeRequestable"
        label={t('admin.letters.field.employeeRequestable')}
        defaultChecked
      />
      <CheckboxInput name="requiresApproval" label={t('admin.letters.field.requiresApproval')} />
      <BodyField label={t('admin.letters.field.bodyEn')} language="en" />
      <BodyField label={t('admin.letters.field.bodyAr')} language="ar" />
      <p className="text-sm text-muted-foreground">
        {t('admin.letters.field.placeholders')}{' '}
        <span dir="ltr" className="font-mono text-xs">
          {PLACEHOLDERS.map((name) => `{{ ${name} }}`).join('  ')}
        </span>
      </p>
      <p className="text-sm text-muted-foreground">{t('admin.letters.field.salaryNote')}</p>
      <CheckboxInput name="publish" label={t('admin.letters.field.publish')} defaultChecked />
    </>
  );
};
