'use client';

import type { ReactNode } from 'react';

/** The pieces of HR's announcement form (announcement-form.tsx). */

export interface AnnouncementChoice {
  readonly value: string;
  readonly label: string;
}

export interface AnnouncementFormLabels {
  readonly titleEn: string;
  readonly titleAr: string;
  readonly bodyEn: string;
  readonly bodyAr: string;
  readonly who: string;
  readonly everyone: string;
  readonly units: string;
  readonly sites: string;
  readonly noChoices: string;
  readonly people: string;
  readonly when: string;
  readonly now: string;
  readonly later: string;
  readonly at: string;
  readonly draft: string;
  readonly send: string;
  readonly sendTo: string;
  readonly schedule: string;
  readonly phone: string;
  readonly phoneHint: string;
}

export interface AnnouncementFormValues {
  readonly announcementId?: string;
  readonly version?: number;
  readonly title?: { readonly en?: string; readonly ar?: string };
  readonly body?: { readonly en?: string; readonly ar?: string };
  readonly kind?: string;
  readonly ids?: readonly string[];
  /** ISO 8601, for one already scheduled. */
  readonly publishAt?: string;
}

export type Kind = 'everyone' | 'units' | 'sites';

export const FIELD = 'w-full rounded-xl border border-input bg-background px-3 py-2 text-sm';
export const CHIP = 'rounded-full border px-4 py-1.5 text-sm font-medium transition-colors';
export const ON = 'border-primary bg-primary text-primary-foreground';
export const OFF = 'border-border bg-background hover:bg-muted';

export const kindOf = (value: string | undefined): Kind =>
  value === 'units' || value === 'sites' ? value : 'everyone';

/** `2026-12-11T09:00` in the reader's time zone, for a datetime-local field. */
export const localInput = (iso: string | undefined): string => {
  if (iso === undefined) return '';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const isoOf = (local: string): string => {
  const at = new Date(local);
  return Number.isNaN(at.getTime()) ? '' : at.toISOString();
};

export const Chips = <TValue extends string>({
  name,
  value,
  options,
  onChange,
}: {
  readonly name: string;
  readonly value: TValue;
  readonly options: readonly { readonly value: TValue; readonly label: string }[];
  readonly onChange: (value: TValue) => void;
}): ReactNode => (
  <div className="flex flex-wrap gap-2" role="radiogroup">
    {options.map((option) => (
      <label key={option.value} className={`${CHIP} ${value === option.value ? ON : OFF}`}>
        <input
          type="radio"
          className="sr-only"
          name={name}
          value={option.value}
          checked={value === option.value}
          onChange={() => {
            onChange(option.value);
          }}
        />
        {option.label}
      </label>
    ))}
  </div>
);

export const TextFields = ({
  labels,
  values,
  onTitle,
  onBody,
}: {
  readonly labels: AnnouncementFormLabels;
  readonly values: AnnouncementFormValues;
  readonly onTitle: (language: 'en' | 'ar', text: string) => void;
  readonly onBody: (language: 'en' | 'ar', text: string) => void;
}): ReactNode => (
  <div className="grid gap-4 sm:grid-cols-2">
    {(['en', 'ar'] as const).map((language) => (
      <div key={language} className="flex flex-col gap-4" dir={language === 'ar' ? 'rtl' : 'ltr'}>
        <label className="flex flex-col gap-1 text-sm font-medium" lang={language}>
          {language === 'en' ? labels.titleEn : labels.titleAr}
          <input
            name={`title.${language}`}
            className={FIELD}
            maxLength={120}
            defaultValue={values.title?.[language] ?? ''}
            onChange={(event) => {
              onTitle(language, event.target.value);
            }}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium" lang={language}>
          {language === 'en' ? labels.bodyEn : labels.bodyAr}
          <textarea
            name={`body.${language}`}
            className={`${FIELD} min-h-32`}
            maxLength={4000}
            defaultValue={values.body?.[language] ?? ''}
            onChange={(event) => {
              onBody(language, event.target.value);
            }}
          />
        </label>
      </div>
    ))}
  </div>
);

export const Targets = ({
  kind,
  choices,
  chosen,
  labels,
  onToggle,
}: {
  readonly kind: Kind;
  readonly choices: readonly AnnouncementChoice[];
  readonly chosen: ReadonlySet<string>;
  readonly labels: AnnouncementFormLabels;
  readonly onToggle: (id: string) => void;
}): ReactNode =>
  kind === 'everyone' ? null : choices.length === 0 ? (
    <p className="text-sm text-muted-foreground">{labels.noChoices}</p>
  ) : (
    <div className="flex max-h-56 flex-wrap gap-2 overflow-y-auto">
      {choices.map((choice) => (
        <label
          key={choice.value}
          className={`${CHIP} ${chosen.has(choice.value) ? 'border-primary/40 bg-primary/10 text-primary' : OFF}`}
        >
          <input
            type="checkbox"
            className="sr-only"
            name={`${kind}Id`}
            value={choice.value}
            checked={chosen.has(choice.value)}
            onChange={() => {
              onToggle(choice.value);
            }}
          />
          {chosen.has(choice.value) ? '✓ ' : '+ '}
          {choice.label}
        </label>
      ))}
    </div>
  );

export const PhonePreview = ({
  labels,
  title,
  body,
}: {
  readonly labels: AnnouncementFormLabels;
  readonly title: string;
  readonly body: string;
}): ReactNode => (
  <aside className="flex flex-col gap-2 text-sm">
    <span className="font-medium text-muted-foreground">{labels.phone}</span>
    <div className="rounded-3xl bg-gradient-to-b from-[#4a2340] to-[#1f2a44] p-4">
      <div className="rounded-2xl bg-white/90 p-3 text-[#1b1b1b]">
        <div className="text-xs text-[#555]">Munaxa Work</div>
        <div className="font-semibold">{title === '' ? '…' : title}</div>
        <div className="line-clamp-3 text-xs">{body.replace(/\s+/g, ' ').slice(0, 160)}</div>
      </div>
    </div>
    <span className="text-xs text-muted-foreground">{labels.phoneHint}</span>
  </aside>
);

export const When = ({
  labels,
  later,
  at,
  onLater,
  onAt,
}: {
  readonly labels: AnnouncementFormLabels;
  readonly later: boolean;
  readonly at: string;
  readonly onLater: (later: boolean) => void;
  readonly onAt: (value: string) => void;
}): ReactNode => (
  <fieldset className="flex flex-col gap-2">
    <legend className="mb-2 text-sm font-medium">{labels.when}</legend>
    <Chips
      name="when"
      value={later ? 'later' : 'now'}
      options={[
        { value: 'now', label: labels.now },
        { value: 'later', label: labels.later },
      ]}
      onChange={(value) => {
        onLater(value === 'later');
      }}
    />
    {later ? (
      <label className="flex w-fit flex-col gap-1 text-sm font-medium">
        {labels.at}
        <input
          type="datetime-local"
          className={FIELD}
          value={at}
          required
          onChange={(event) => {
            onAt(event.target.value);
          }}
        />
        <input type="hidden" name="publishAt" value={isoOf(at)} />
      </label>
    ) : null}
  </fieldset>
);
