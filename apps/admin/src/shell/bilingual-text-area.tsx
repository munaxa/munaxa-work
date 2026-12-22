import type { ReactNode } from 'react';
import { Field, Textarea } from '@munaxa/ui';

import { translator, type Language } from './locale';

/**
 * A long text in both languages, one box under the other, for text that is pasted rather than typed
 * (a job description, owner 22 Dec 2026). Either language may be left blank: the API shows the one
 * given in both.
 */
export const BilingualTextArea = ({
  name,
  label,
  language,
  hint,
  defaultValue,
  maxLength = 8000,
  rows = 8,
}: {
  readonly name: string;
  readonly label: string;
  readonly language: Language;
  readonly hint?: string;
  readonly defaultValue?: { readonly en?: string; readonly ar?: string } | undefined;
  readonly maxLength?: number;
  readonly rows?: number;
}): ReactNode => {
  const t = translator(language);
  return (
    <div className="flex flex-col gap-4">
      <Field
        label={`${label} (${t('admin.form.inEnglish')})`}
        {...(hint === undefined ? {} : { hint })}
      >
        <Textarea
          name={`${name}.en`}
          dir="ltr"
          lang="en"
          rows={rows}
          maxLength={maxLength}
          {...(defaultValue?.en === undefined ? {} : { defaultValue: defaultValue.en })}
        />
      </Field>
      <Field label={`${label} (${t('admin.form.inArabic')})`}>
        <Textarea
          name={`${name}.ar`}
          dir="rtl"
          lang="ar"
          rows={rows}
          maxLength={maxLength}
          {...(defaultValue?.ar === undefined ? {} : { defaultValue: defaultValue.ar })}
        />
      </Field>
    </div>
  );
};
