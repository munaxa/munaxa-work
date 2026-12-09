import type { ReactNode } from 'react';
import { Badge, Card } from '@munaxa/ui';
import type { PersonProfileView } from '@work/people/contracts';

import { textIn } from '../people/locale';
import type { Language, Translate } from '../shell/locale';

import { hireStep } from './steps-address';

/**
 * Step 1 of "New employee" once the person exists (owner test, 9 Dec 2026): what was saved, read
 * back from People rather than echoed from the form, so a detail the API refused shows as "not
 * saved" instead of disappearing. Reached by "Back" from step 2, and straight after step 1 when a
 * detail was refused. The person is never created twice: corrections are made on the person's own
 * page, and "Continue" goes on to the job.
 */

const current = <TItem extends { readonly withdrawn?: boolean; readonly isPrimary?: boolean }>(
  items: readonly TItem[] | undefined,
): TItem | undefined =>
  items?.find((item) => item.withdrawn !== true && item.isPrimary === true) ??
  items?.find((item) => item.withdrawn !== true);

const contact = (
  profile: PersonProfileView | undefined,
  channel: 'email' | 'mobile',
): string | undefined =>
  profile?.contacts?.find((entry) => entry.channel === channel && entry.effectiveTo === undefined)
    ?.value;

interface Line {
  readonly key: string;
  readonly value: string | undefined;
  /** A line HR must fill before the employee is complete (the national ID, owner 9 Dec 2026). */
  readonly required?: boolean;
}

const linesOf = (profile: PersonProfileView | undefined, language: Language): readonly Line[] => {
  const identifier = current(profile?.identifiers);
  const nationality = current(profile?.nationalities)?.countryCode;
  const names = new Intl.DisplayNames([language], { type: 'region' });
  return [
    { key: 'name', value: textIn(profile?.person.legalName, language) },
    {
      key: 'nationalId',
      value: identifier === undefined ? undefined : (identifier.value ?? identifier.maskedValue),
      required: true,
    },
    {
      key: 'nationality',
      value: nationality === undefined ? undefined : (names.of(nationality) ?? nationality),
    },
    { key: 'workEmail', value: contact(profile, 'email') },
    { key: 'mobile', value: contact(profile, 'mobile') },
  ];
};

export const PersonSaved = ({
  t,
  language,
  personId,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly personId: string;
  readonly profile: PersonProfileView | undefined;
}): ReactNode => (
  <Card className="flex flex-col gap-4 p-6">
    <div className="flex flex-col gap-1">
      <h2 className="text-lg font-medium">{t('admin.hire.saved.title')}</h2>
      <p className="text-sm text-muted-foreground">{t('admin.hire.saved.lead')}</p>
    </div>
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
      {linesOf(profile, language).map((line) => (
        <div key={line.key} className="contents">
          <dt className="text-muted-foreground">{t(`admin.hire.saved.${line.key}`)}</dt>
          <dd>
            {line.value === undefined ? (
              <Badge tone={line.required === true ? 'danger' : 'muted'}>
                {t('admin.hire.saved.notSaved')}
              </Badge>
            ) : (
              <bdi>{line.value}</bdi>
            )}
          </dd>
        </div>
      ))}
    </dl>
    <div className="flex flex-wrap items-center gap-3">
      <a
        className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        href={hireStep(language, 'job', { personId })}
      >
        {t('admin.hire.saved.continue')}
      </a>
      <a
        className="text-sm underline underline-offset-4"
        href={`/people/${encodeURIComponent(personId)}?lang=${language}`}
      >
        {t('admin.hire.saved.correct')}
      </a>
    </div>
  </Card>
);

/** "Back" on step 2: to what step 1 saved, never to an empty form that would add the person again. */
export const BackToPerson = ({
  t,
  language,
  personId,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly personId: string;
}): ReactNode => (
  <p className="text-sm">
    <a className="underline underline-offset-4" href={hireStep(language, 'person', { personId })}>
      {t('admin.hire.backToPerson')}
    </a>
  </p>
);
