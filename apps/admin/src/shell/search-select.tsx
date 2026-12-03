'use client';

import { useState, type ReactNode } from 'react';
import { Combobox, Field } from '@munaxa/ui';

import type { Choice } from './form-kit';

/**
 * A choice with a search box, for lists too long to scroll (owner request 3 Dec 2026: choosing a
 * manager from a plain dropdown of every employee). Typing filters by name and employee number,
 * because each label carries both.
 *
 * It sends its value with the form like any field, through a hidden input under the same name, so
 * the server action behind the form reads it exactly as it read the plain dropdown.
 */
export const SearchSelectInput = ({
  name,
  label,
  choices,
  required = false,
  placeholder,
  searchPlaceholder,
  empty,
  defaultValue,
}: {
  readonly name: string;
  readonly label: string;
  readonly choices: readonly Choice[];
  readonly required?: boolean;
  readonly placeholder: string;
  readonly searchPlaceholder: string;
  readonly empty: string;
  readonly defaultValue?: string;
}): ReactNode => {
  const [value, setValue] = useState(defaultValue ?? '');
  return (
    <Field label={label} required={required}>
      <Combobox
        options={choices.map((choice) => ({ value: choice.value, label: choice.label }))}
        value={value}
        onChange={setValue}
        labels={{ placeholder, searchPlaceholder, empty }}
      />
      <input type="hidden" name={name} value={value} />
    </Field>
  );
};
