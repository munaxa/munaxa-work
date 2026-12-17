'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Field, Select, Textarea } from '@munaxa/ui';

import { swappedText, templateText } from './letter-templates';

type Lang = 'en' | 'ar';

/**
 * The kind of letter and its text in both languages, together: picking another kind puts that
 * kind's ready text in each box HR has not changed (owner, 17 Dec 2026). A box HR wrote in keeps
 * HR's words. Plain form fields, so the form still posts without script.
 */
export const KindAndText = ({
  kindLabel,
  kinds,
  bodyLabels,
}: {
  readonly kindLabel: string;
  readonly kinds: readonly { readonly value: string; readonly label: string }[];
  readonly bodyLabels: Readonly<Record<Lang, string>>;
}): ReactNode => {
  const [kind, setKind] = useState('employment');
  const boxes = { en: useRef<HTMLTextAreaElement>(null), ar: useRef<HTMLTextAreaElement>(null) };
  const choose = (next: string): void => {
    for (const language of ['en', 'ar'] as const) {
      const box = boxes[language].current;
      if (box !== null) box.value = swappedText(box.value, kind, next, language);
    }
    setKind(next);
  };
  return (
    <>
      <Field label={kindLabel} required>
        <Select
          name="category"
          required
          value={kind}
          onChange={(event) => choose(event.currentTarget.value)}
        >
          {kinds.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </Select>
      </Field>
      {(['en', 'ar'] as const).map((language) => (
        <Field key={language} label={bodyLabels[language]} required>
          <Textarea
            ref={boxes[language]}
            name={`body.${language}`}
            dir={language === 'ar' ? 'rtl' : 'ltr'}
            lang={language}
            required
            maxLength={8000}
            rows={9}
            defaultValue={templateText('employment', language)}
          />
        </Field>
      ))}
    </>
  );
};
