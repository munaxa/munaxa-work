import type { ReactNode } from 'react';
import type { PersonHistoryView } from '@work/people/contracts';

import { BilingualInput, FieldRow, SelectInput, TextInput } from '../shell/form-kit';
import { formatDate } from '../shell/format';
import type { Language, Translate } from '../shell/locale';
import { holds } from '../shell/session-profile';

import { textIn } from './locale';
import { addBackground, addLanguage, saveMilitaryService } from './personal-actions';
import type { PersonalProps } from './personal-identity';
import { ChangePanel, InfoBox, InfoRows } from './personal-parts';

/**
 * Education and background on the Personal tab (owner 22 Dec 2026): schools, past jobs,
 * certificates, languages and, for Jordanian men, military service. Schools, jobs and languages
 * are added one at a time (People keeps each as its own record); military service is changed.
 */

const HISTORY = ['education', 'experience', 'certification'] as const;
const LANGUAGES = ['ar', 'en', 'fr', 'de', 'tr', 'ru', 'es', 'it', 'hi', 'ur', 'tl'] as const;
const PROFICIENCIES = ['basic', 'conversational', 'professional', 'fluent', 'native'] as const;
export const MILITARY = [
  'completed',
  'exempted',
  'postponed',
  'serving',
  'not-applicable',
] as const;

const period = (row: PersonHistoryView, language: Language): string =>
  [
    formatDate(row.fromDate, language),
    row.toDate === undefined ? '' : formatDate(row.toDate, language),
  ]
    .filter(Boolean)
    .join(' – ');

const HistoryList = ({
  t,
  language,
  rows,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly rows: readonly PersonHistoryView[];
}): ReactNode =>
  rows.length === 0 ? null : (
    <ul className="flex flex-col gap-2 text-sm">
      {rows.map((row) => (
        <li
          key={row.historyId}
          className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-2"
        >
          <span>
            <span className="text-muted-foreground">
              {t(`admin.personal.history.${row.kind}`)}:{' '}
            </span>
            <bdi className="font-semibold">{textIn(row.title, language)}</bdi>
            {' · '}
            <bdi>{textIn(row.organizationName, language)}</bdi>
          </span>
          <span className="text-muted-foreground">{period(row, language)}</span>
        </li>
      ))}
    </ul>
  );

const AddHistory = ({ t, language, profile, back }: PersonalProps): ReactNode => (
  <ChangePanel
    t={t}
    title={t('admin.personal.addHistory')}
    label={`+ ${t('admin.personal.addHistoryButton')}`}
    action={addBackground}
    wide
    hidden={{ back, personId: profile.person.personId }}
  >
    <SelectInput
      name="kind"
      label={t('admin.personal.historyKind')}
      required
      choices={HISTORY.map((kind) => ({ value: kind, label: t(`admin.personal.history.${kind}`) }))}
    />
    <BilingualInput
      name="title"
      label={t('admin.personal.historyTitle')}
      language={language}
      required={false}
    />
    <BilingualInput
      name="organizationName"
      label={t('admin.personal.historyPlace')}
      language={language}
      required={false}
    />
    <FieldRow>
      <TextInput name="fromDate" type="date" label={t('admin.personal.from')} required />
      <TextInput name="toDate" type="date" label={t('admin.personal.to')} />
    </FieldRow>
  </ChangePanel>
);

const AddLanguage = ({ t, language, profile, back }: PersonalProps): ReactNode => {
  const names = new Intl.DisplayNames([language], { type: 'language' });
  return (
    <ChangePanel
      t={t}
      title={t('admin.personal.addLanguage')}
      label={`+ ${t('admin.personal.addLanguageButton')}`}
      action={addLanguage}
      hidden={{ back, personId: profile.person.personId }}
    >
      <SelectInput
        name="capabilityCode"
        label={t('admin.personal.language')}
        required
        choices={LANGUAGES.map((code) => ({ value: code, label: names.of(code) ?? code }))}
      />
      <SelectInput
        name="level"
        label={t('admin.personal.level')}
        required
        choices={PROFICIENCIES.map((level) => ({
          value: level,
          label: t(`admin.personal.levels.${level}`),
        }))}
      />
    </ChangePanel>
  );
};

const MilitaryForm = ({ t, profile, back }: PersonalProps): ReactNode => (
  <ChangePanel
    t={t}
    title={t('admin.personal.military')}
    action={saveMilitaryService}
    hidden={{
      back,
      personId: profile.person.personId,
      expectedVersion: String(profile.person.version),
    }}
  >
    <SelectInput
      name="militaryServiceCode"
      label={t('admin.personal.military')}
      placeholder={t('admin.personal.notGiven')}
      choices={MILITARY.map((code) => ({
        value: code,
        label: t(`admin.personal.militaryValue.${code}`),
      }))}
      {...(profile.person.militaryServiceCode === undefined
        ? {}
        : { defaultValue: profile.person.militaryServiceCode })}
    />
  </ChangePanel>
);

export const BackgroundBox = (props: PersonalProps): ReactNode => {
  const { t, language, profile, reader } = props;
  const history = (profile.history ?? []).filter((row) => !row.withdrawn);
  const languages = (profile.capabilities ?? []).filter(
    (row) => !row.withdrawn && row.kind === 'language',
  );
  const names = new Intl.DisplayNames([language], { type: 'language' });
  const military = profile.person.militaryServiceCode;
  const changes = [
    holds(reader, 'people.history.manage') ? <AddHistory key="history" {...props} /> : null,
    holds(reader, 'people.capability.manage') ? <AddLanguage key="language" {...props} /> : null,
    holds(reader, 'people.person.manage') && !profile.person.sensitiveWithheld ? (
      <MilitaryForm key="military" {...props} />
    ) : null,
  ].filter((one) => one !== null);
  return (
    <InfoBox
      id="background"
      icon="briefcase"
      title={t('admin.personal.background')}
      change={
        changes.length === 0 ? undefined : <div className="flex flex-wrap gap-2">{changes}</div>
      }
    >
      <InfoRows
        t={t}
        rows={[
          {
            label: t('admin.personal.languages'),
            value: languages
              .map(
                (row) =>
                  `${names.of(row.capabilityCode) ?? row.capabilityCode} (${t(`admin.personal.levels.${row.level}`)})`,
              )
              .join(', '),
          },
          {
            label: t('admin.personal.military'),
            value:
              military === undefined ? undefined : t(`admin.personal.militaryValue.${military}`),
          },
        ]}
      />
      {history.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('admin.personal.noHistory')}</p>
      ) : (
        <HistoryList t={t} language={language} rows={history} />
      )}
    </InfoBox>
  );
};
