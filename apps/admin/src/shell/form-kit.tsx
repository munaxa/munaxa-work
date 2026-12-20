import type { ReactNode } from 'react';
import { Alert, Button, Card, Field, Input, Select, Textarea } from '@munaxa/ui';

import { Checkbox } from './client-checkbox';
import { DateField, DateRangeField } from './calendar';

import { MFA_SIGN_IN } from './access-state';
import type { Flash, SetupCodeHandover } from './form-result';
import { translator, type Language } from './locale';
import { problemText } from './problem-text';

/**
 * The building blocks of every form in this portal.
 *
 * Plain HTML forms posted to server actions: they work before any script has loaded, a keyboard
 * reaches every control in reading order, and each control is labelled by the shared `Field`, which
 * wires the label, the hint and the error to the control for a screen reader. The design system's
 * `Input`, `Select`, `Textarea`, `Checkbox` and `Button` are used as they are, so the forms look like
 * the rest of Munaxa.
 *
 * Nothing here decides what anybody may do. A form is offered when the person's grants say the API
 * would accept it, and the API is still the only check.
 */

export type ServerAction = (form: FormData) => Promise<void>;

export interface Choice {
  readonly value: string;
  readonly label: string;
}

/** A titled card holding one form, with the hidden return address every action needs. */
export const FormCard = ({
  title,
  description,
  action,
  back,
  submitLabel,
  children,
}: {
  readonly title: string;
  readonly description?: string;
  readonly action: ServerAction;
  readonly back: string;
  readonly submitLabel: string;
  readonly children: ReactNode;
}): ReactNode => (
  <Card className="flex flex-col gap-4 p-6">
    <div className="flex flex-col gap-1">
      <h2 className="text-lg font-medium">{title}</h2>
      {description === undefined ? null : (
        <p className="text-sm text-muted-foreground">{description}</p>
      )}
    </div>
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      {children}
      <div>
        <Button type="submit">{submitLabel}</Button>
      </div>
    </form>
  </Card>
);

/** Two or three fields side by side on a wide screen, stacked on a phone. */
export const FieldRow = ({ children }: { readonly children: ReactNode }): ReactNode => (
  <div className="grid gap-4 sm:grid-cols-2">{children}</div>
);

const PlainInput = ({
  name,
  type,
  required,
  maxLength,
  defaultValue,
  dir,
  inputMode,
}: {
  readonly name: string;
  readonly type: string;
  readonly required: boolean;
  readonly maxLength: number;
  readonly defaultValue: string | undefined;
  readonly dir: 'ltr' | 'rtl' | undefined;
  readonly inputMode: 'numeric' | 'decimal' | 'text' | undefined;
}): ReactNode => (
  <Input
    name={name}
    type={type}
    required={required}
    maxLength={type === 'text' ? maxLength : undefined}
    {...(defaultValue === undefined ? {} : { defaultValue })}
    {...(dir === undefined ? {} : { dir })}
    {...(inputMode === undefined ? {} : { inputMode })}
    {...(type === 'number' ? { step: 'any' } : {})}
  />
);

/** A period in one pop-up calendar: first day, last day, OK (owner test, 20 Dec 2026). */
export const DateRangeInput = ({
  label,
  fromName,
  toName,
  defaultFrom,
  defaultTo,
  required = false,
  hint,
}: {
  readonly label: string;
  readonly fromName: string;
  readonly toName: string;
  readonly defaultFrom?: string;
  readonly defaultTo?: string;
  readonly required?: boolean;
  readonly hint?: string;
}): ReactNode => (
  <Field label={label} required={required} {...(hint === undefined ? {} : { hint })}>
    <DateRangeField
      fromName={fromName}
      toName={toName}
      defaultFrom={defaultFrom}
      defaultTo={defaultTo}
      required={required}
    />
  </Field>
);

export const TextInput = ({
  name,
  label,
  required = false,
  type = 'text',
  hint,
  defaultValue,
  dir,
  inputMode,
  maxLength = 200,
}: {
  readonly name: string;
  readonly label: string;
  readonly required?: boolean;
  readonly type?: 'text' | 'date' | 'month' | 'email' | 'number' | 'tel' | 'time';
  readonly hint?: string;
  readonly defaultValue?: string;
  readonly dir?: 'ltr' | 'rtl';
  readonly inputMode?: 'numeric' | 'decimal' | 'text';
  readonly maxLength?: number;
}): ReactNode => (
  <Field label={label} required={required} {...(hint === undefined ? {} : { hint })}>
    {type === 'date' ? (
      // One pop-up calendar for every date (owner test, 20 Dec 2026).
      <DateField name={name} required={required} defaultValue={defaultValue} />
    ) : (
      <PlainInput {...{ name, type, required, maxLength, defaultValue, dir, inputMode }} />
    )}
  </Field>
);

/**
 * A name in both first-class languages. Each field carries its own direction and language, so the
 * Arabic one is typed right to left even on an English page.
 */
export const BilingualInput = ({
  name,
  label,
  language,
  required = true,
  defaultValue,
}: {
  readonly name: string;
  readonly label: string;
  readonly language: Language;
  readonly required?: boolean;
  readonly defaultValue?: { readonly en?: string; readonly ar?: string };
}): ReactNode => {
  const t = translator(language);
  return (
    <FieldRow>
      <Field label={`${label} (${t('admin.form.inEnglish')})`} required={required}>
        <Input
          name={`${name}.en`}
          dir="ltr"
          lang="en"
          required={required}
          maxLength={200}
          {...(defaultValue?.en === undefined ? {} : { defaultValue: defaultValue.en })}
        />
      </Field>
      <Field label={`${label} (${t('admin.form.inArabic')})`} required={required}>
        <Input
          name={`${name}.ar`}
          dir="rtl"
          lang="ar"
          required={required}
          maxLength={200}
          {...(defaultValue?.ar === undefined ? {} : { defaultValue: defaultValue.ar })}
        />
      </Field>
    </FieldRow>
  );
};

export const SelectInput = ({
  name,
  label,
  choices,
  required = false,
  placeholder,
  hint,
  defaultValue,
}: {
  readonly name: string;
  readonly label: string;
  readonly choices: readonly Choice[];
  readonly required?: boolean;
  readonly placeholder?: string;
  readonly hint?: string | undefined;
  readonly defaultValue?: string;
}): ReactNode => (
  <Field label={label} required={required} {...(hint === undefined ? {} : { hint })}>
    <Select name={name} required={required} defaultValue={defaultValue ?? ''}>
      <option value="">{placeholder ?? '—'}</option>
      {choices.map((choice) => (
        <option key={choice.value} value={choice.value}>
          {choice.label}
        </option>
      ))}
    </Select>
  </Field>
);

export const TextAreaInput = ({
  name,
  label,
  required = false,
  hint,
}: {
  readonly name: string;
  readonly label: string;
  readonly required?: boolean;
  readonly hint?: string;
}): ReactNode => (
  <Field label={label} required={required} {...(hint === undefined ? {} : { hint })}>
    <Textarea name={name} required={required} maxLength={2000} rows={3} />
  </Field>
);

export const CheckboxInput = ({
  name,
  label,
  value = 'on',
  defaultChecked = false,
}: {
  readonly name: string;
  readonly label: string;
  readonly value?: string;
  readonly defaultChecked?: boolean;
}): ReactNode => (
  <Checkbox name={name} value={value} label={label} defaultChecked={defaultChecked} />
);

/**
 * One button that does one thing to one record — approve, publish, activate — with the record's
 * identifiers and version as hidden fields. A form of its own, so it works without a script.
 */
export const InlineAction = ({
  action,
  back,
  fields,
  label,
  variant = 'outline',
}: {
  readonly action: ServerAction;
  readonly back: string;
  readonly fields: Readonly<Record<string, string>>;
  readonly label: string;
  readonly variant?: 'default' | 'outline' | 'destructive' | 'secondary';
}): ReactNode => (
  <form action={action} className="inline">
    <input type="hidden" name="back" value={back} />
    {Object.entries(fields).map(([name, value]) => (
      <input key={name} type="hidden" name={name} value={value} />
    ))}
    <Button type="submit" size="sm" variant={variant}>
      {label}
    </Button>
  </form>
);

/** What happened to the last form, said once, on the page the person was sent back to. */
/** Refusals that signing in again (with the second factor) resolves; the banner links to it. */
const SIGN_IN_AGAIN = new Set([
  'admin.problem.mfaRequired',
  'admin.problem.reauthenticate',
  'admin.problem.reauthenticateReset',
  'admin.problem.setupCodeReauthenticate',
  'admin.problem.signInRuleReauthenticate',
]);

const withCounts = (text: string, counts: Readonly<Record<string, number>> | undefined): string =>
  counts === undefined
    ? text
    : text.replace(/\{([a-zA-Z]+)\}/g, (whole, name: string) =>
        counts[name] === undefined ? whole : String(counts[name]),
      );

export const FlashBanner = ({
  flash,
  language,
}: {
  readonly flash: Flash | undefined;
  readonly language: Language;
}): ReactNode => {
  if (flash === undefined) return null;
  const t = translator(language);
  const explained = flash.detail === undefined ? undefined : problemText(flash.detail, language);

  return (
    <Alert tone={flash.tone} live="status" title={withCounts(t(flash.message), flash.counts)}>
      {flash.tone === 'success' && flash.handover !== undefined ? (
        <SetupCodeCard handover={flash.handover} language={language} />
      ) : null}
      {flash.tone === 'success' && flash.connectionKey !== undefined ? (
        <div className="mt-2 flex flex-col gap-2">
          <code
            dir="ltr"
            className="block rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm break-all select-all"
          >
            {flash.connectionKey}
          </code>
          <p>{t('admin.fingerprint.keyOnce')}</p>
        </div>
      ) : null}
      {flash.tone === 'danger' && explained !== undefined ? <p>{explained}</p> : null}
      {SIGN_IN_AGAIN.has(flash.message) ? (
        <p>
          <a className="underline underline-offset-4" href={MFA_SIGN_IN}>
            {t('admin.access.mfaRequired.action')}
          </a>
        </p>
      ) : null}
    </Alert>
  );
};

/**
 * A setup code for an employee with no email (ADR-0083), shown once: what they type, and until
 * when. Numbers and codes stay left-to-right in Arabic too.
 */
const SetupCodeCard = ({
  handover,
  language,
}: {
  readonly handover: SetupCodeHandover;
  readonly language: Language;
}): ReactNode => {
  const t = translator(language);
  const until = new Date(handover.expiresAt);
  const when = Number.isNaN(until.getTime())
    ? handover.expiresAt
    : new Intl.DateTimeFormat(language === 'ar' ? 'ar' : 'en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        numberingSystem: 'latn',
      }).format(until);
  const rows: readonly (readonly [string, string])[] = [
    [t('admin.handover.organisation'), handover.organisation],
    [t('admin.handover.employeeNumber'), handover.employeeNumber],
    [t('admin.handover.code'), `${handover.code.slice(0, 4)} ${handover.code.slice(4)}`],
  ];
  return (
    <div className="mt-2 flex flex-col gap-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>
              <bdi dir="ltr" className="font-mono text-base font-semibold tracking-wider">
                {value}
              </bdi>
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-sm">
        {t('admin.handover.until')} <bdi dir="ltr">{when}</bdi>
      </p>
      <p className="text-sm">{t('admin.handover.steps')}</p>
      <p className="text-xs text-muted-foreground">{t('admin.handover.once')}</p>
    </div>
  );
};

/** Says, once, that the person may read a page but not change it, and who can. */
export const ReadOnlyNote = ({ language }: { readonly language: Language }): ReactNode => (
  <p className="text-sm text-muted-foreground">{translator(language)('admin.form.readOnly')}</p>
);
