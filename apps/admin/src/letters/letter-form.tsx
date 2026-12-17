import type { ReactNode } from 'react';

import { BilingualInput, CheckboxInput, type Choice } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { KindAndText } from './kind-text';
import { CATEGORIES, PLACEHOLDERS } from './letter-text';

/**
 * HR's "New letter" fields (owner, 9 Dec 2026): what the letter is called, what kind it is, who
 * may ask for it, and its text in English and Arabic with the placeholders the API fills in. Each
 * kind starts with its own ready text (letter-templates.ts).
 */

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
      <CheckboxInput
        name="employeeRequestable"
        label={t('admin.letters.field.employeeRequestable')}
        defaultChecked
      />
      <CheckboxInput name="requiresApproval" label={t('admin.letters.field.requiresApproval')} />
      <KindAndText
        kindLabel={t('admin.letters.field.category')}
        kinds={categories}
        bodyLabels={{ en: t('admin.letters.field.bodyEn'), ar: t('admin.letters.field.bodyAr') }}
      />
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
