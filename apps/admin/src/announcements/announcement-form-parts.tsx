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
  readonly phoneScreen: string;
  readonly phoneFrom: string;
  readonly stepWhat: string;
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

interface Words {
  readonly en: string;
  readonly ar: string;
}

const Megaphone = (): ReactNode => (
  <span
    aria-hidden
    className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#F7EEF2] text-2xl text-[#6E1E43]"
  >
    📣
  </span>
);

/**
 * The opened announcement exactly as the Work app draws it (owner, 13 Dec 2026: "only show the
 * opened mobile"): the "Announcement" page, the megaphone, the English title above the Arabic one,
 * "HR · date", then the English text above the Arabic text.
 */
export const PhonePreview = ({
  labels,
  title,
  body,
  when,
}: {
  readonly labels: AnnouncementFormLabels;
  readonly title: Words;
  readonly body: Words;
  readonly when: string;
}): ReactNode => (
  <aside className="flex flex-col gap-2 text-sm">
    <span className="font-medium text-muted-foreground">{labels.phone}</span>
    <div className="overflow-hidden rounded-[2rem] border-[6px] border-[#111] bg-[#F6F4F5] shadow-lg">
      <div className="flex items-center gap-3 bg-[#3B0D22] px-4 pb-4 pt-3 text-white">
        <span aria-hidden>‹</span>
        <span className="text-base font-semibold">{labels.phoneScreen}</span>
      </div>
      <div className="flex min-h-[26rem] flex-col gap-3 p-4 text-[#1A1A1F]">
        <Megaphone />
        {title.en === '' && title.ar === '' ? (
          <div className="text-lg font-semibold text-[#5F5A63]">…</div>
        ) : null}
        {title.en === '' ? null : (
          <div className="text-lg font-semibold" dir="ltr" lang="en">
            {title.en}
          </div>
        )}
        {title.ar === '' ? null : (
          <div className="text-lg font-semibold" dir="rtl" lang="ar">
            {title.ar}
          </div>
        )}
        <div className="text-xs text-[#5F5A63]">
          {labels.phoneFrom} · {when}
        </div>
        {body.en === '' ? null : (
          <p className="whitespace-pre-wrap text-sm" dir="ltr" lang="en">
            {body.en}
          </p>
        )}
        {body.ar === '' ? null : (
          <p className="whitespace-pre-wrap text-sm" dir="rtl" lang="ar">
            {body.ar}
          </p>
        )}
      </div>
    </div>
    <span className="text-xs text-muted-foreground">{labels.phoneHint}</span>
  </aside>
);

/** One numbered step of the writer: 1 What it says, 2 Who gets it, 3 When. */
export const Step = ({
  number,
  title,
  children,
}: {
  readonly number: number;
  readonly title: string;
  readonly children: ReactNode;
}): ReactNode => (
  <section className="flex flex-col gap-3 border-t border-border pt-5 first:border-t-0 first:pt-0">
    <h2 className="flex items-center gap-2 text-base font-semibold">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#5b1a2b] text-xs text-white">
        {number}
      </span>
      {title}
    </h2>
    {children}
  </section>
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
    <legend className="sr-only">{labels.when}</legend>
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
