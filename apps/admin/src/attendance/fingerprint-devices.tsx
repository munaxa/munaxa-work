import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { WorkSitesView } from '@work/attendance/contracts';

import { apiRead } from '../shell/api-request';
import { jobLookup, jobPeople, type JobPerson } from '../shell/choices';
import { FormCard, ReadOnlyNote, SelectInput, TextInput } from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';

import { DASH, instant } from './exact';
import {
  clearDeviceNumber,
  ignoreDeviceNumber,
  setDeviceNumber,
  setOwnDeviceNumbers,
  stopIgnoringDeviceNumber,
} from './fingerprint-actions';
import type { Language, Translate } from './locale';
import {
  KeysTable,
  NewKeyForm,
  type ConnectorKeyView,
  type FingerprintProps,
} from './fingerprint-keys';
import { PersonCell } from './overview-people';
import { Head, ListPanel, Pill } from './view-frame';

/**
 * Attendance > Fingerprint devices (owner approved the Munaxa Attendance Connector design, 15 Dec
 * 2026). A connection key per site for the connector on the customer's computer, whether each
 * connector is working, the device numbers that matched nobody, and how people are numbered on the
 * device: by default the employee number's digits (EMP-2023-000004 is 2023000004), one number per
 * person; a company whose devices already hold other numbers turns on its own numbers.
 * Everything here needs `attendance.policy.manage`.
 */

export interface FingerprintData {
  readonly ownNumbers: boolean;
  readonly keys: readonly ConnectorKeyView[];
  readonly unmatched: readonly {
    readonly id: string;
    readonly keyId: string;
    readonly number: string;
    readonly nameOnDevice?: string;
    readonly lastSeenAt: string;
    readonly punches: number;
    readonly ignoredAt?: string;
  }[];
  readonly numbers: readonly { readonly employmentId: string; readonly deviceNumber: string }[];
}

const EMPTY: FingerprintData = { ownNumbers: false, keys: [], unmatched: [], numbers: [] };

export const fingerprintBack = (language: Language): string =>
  `/attendance?view=devices&lang=${language}`;

type UnmatchedRow = FingerprintData['unmatched'][number];

const RowButton = ({
  action,
  back,
  id,
  label,
  title,
}: {
  readonly action: (form: FormData) => Promise<void>;
  readonly back: string;
  readonly id: string;
  readonly label: string;
  readonly title?: string;
}): ReactNode => (
  <form action={action} className="flex justify-end">
    <input type="hidden" name="back" value={back} />
    <input type="hidden" name="unmatchedId" value={id} />
    <Button type="submit" variant="outline" size="sm" title={title}>
      {label}
    </Button>
  </form>
);

const UnmatchedLine = ({
  t,
  language,
  back,
  row,
  site,
}: FingerprintProps & {
  readonly row: UnmatchedRow;
  readonly site: string | undefined;
}): ReactNode => (
  <tr className="border-b border-border last:border-0">
    <td className="px-3 py-3 font-mono" dir="ltr">
      {row.number}
    </td>
    <td className="px-3 py-3">{row.nameOnDevice ?? DASH}</td>
    <td className="px-3 py-3">{site ?? DASH}</td>
    <td className="px-3 py-3 tabular-nums">
      <Pill tone={row.punches > 0 ? 'amber' : 'muted'}>
        <bdi>{row.punches}</bdi>
      </Pill>
    </td>
    <td className="px-3 py-3 whitespace-nowrap">{instant(row.lastSeenAt, language)}</td>
    <td className="px-3 py-3">
      <RowButton
        action={ignoreDeviceNumber}
        back={back}
        id={row.id}
        label={t('admin.fingerprint.ignore')}
        title={t('admin.fingerprint.ignoreTitle')}
      />
    </td>
  </tr>
);

const UnmatchedTable = ({
  t,
  language,
  back,
  data,
}: FingerprintProps & { readonly data: FingerprintData }): ReactNode => {
  const sites = new Map(data.keys.map((row) => [row.id, row.name]));
  const rows: readonly UnmatchedRow[] = data.unmatched.filter((row) => row.ignoredAt === undefined);
  return (
    <section id="unmatched" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">{t('admin.fingerprint.unmatched')}</h2>
        <p className="text-sm text-muted-foreground">{t('admin.fingerprint.unmatchedLead')}</p>
      </div>
      <ListPanel
        t={t}
        language={language}
        position={undefined}
        href={() => back}
        empty={rows.length === 0 ? t('admin.fingerprint.noUnmatched') : undefined}
      >
        <table className="w-full text-sm">
          <Head
            labels={[
              t('admin.fingerprint.deviceNumber'),
              t('admin.fingerprint.nameOnDevice'),
              t('admin.fingerprint.site'),
              t('admin.fingerprint.punchesWaiting'),
              t('admin.fingerprint.lastSeen'),
              '',
            ]}
          />
          <tbody>
            {rows.map((row) => (
              <UnmatchedLine
                key={row.id}
                t={t}
                language={language}
                back={back}
                row={row}
                site={sites.get(row.keyId)}
              />
            ))}
          </tbody>
        </table>
      </ListPanel>
    </section>
  );
};

/** Numbers HR ignored (owner, 22 Dec 2026): shown only when there are some, each with an undo. */
const IgnoredTable = ({
  t,
  language,
  back,
  data,
}: FingerprintProps & { readonly data: FingerprintData }): ReactNode => {
  const sites = new Map(data.keys.map((row) => [row.id, row.name]));
  const rows = data.unmatched.filter((row) => row.ignoredAt !== undefined);
  if (rows.length === 0) return null;
  return (
    <section id="ignored" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">{t('admin.fingerprint.ignoredList')}</h2>
        <p className="text-sm text-muted-foreground">{t('admin.fingerprint.ignoredLead')}</p>
      </div>
      <ListPanel t={t} language={language} position={undefined} href={() => back} empty={undefined}>
        <table className="w-full text-sm">
          <Head
            labels={[
              t('admin.fingerprint.deviceNumber'),
              t('admin.fingerprint.nameOnDevice'),
              t('admin.fingerprint.site'),
              t('admin.fingerprint.ignoredSince'),
              '',
            ]}
          />
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-border last:border-0">
                <td className="px-3 py-3 font-mono" dir="ltr">
                  {row.number}
                </td>
                <td className="px-3 py-3">{row.nameOnDevice ?? DASH}</td>
                <td className="px-3 py-3">{sites.get(row.keyId) ?? DASH}</td>
                <td className="px-3 py-3 whitespace-nowrap">
                  {instant(row.ignoredAt ?? row.lastSeenAt, language)}
                </td>
                <td className="px-3 py-3">
                  <RowButton
                    action={stopIgnoringDeviceNumber}
                    back={back}
                    id={row.id}
                    label={t('admin.fingerprint.stopIgnoring')}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ListPanel>
    </section>
  );
};

const NumbersRule = ({
  t,
  back,
  ownNumbers,
}: Omit<FingerprintProps, 'language'> & { readonly ownNumbers: boolean }): ReactNode => (
  <section className="work-panel flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
    <h2 className="font-display text-lg font-semibold">{t('admin.fingerprint.numbers')}</h2>
    <p className="text-sm">{t('admin.fingerprint.numbersLead')}</p>
    <form action={setOwnDeviceNumbers} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="back" value={back} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="ownNumbers" defaultChecked={ownNumbers} />
        {t('admin.fingerprint.ownNumbers')}
      </label>
      <Button type="submit" size="sm">
        {t('admin.fingerprint.save')}
      </Button>
    </form>
    <p className="text-xs text-muted-foreground">{t('admin.fingerprint.ownNumbersHint')}</p>
  </section>
);

const OwnNumbersTable = ({
  t,
  language,
  back,
  data,
  people,
}: FingerprintProps & {
  readonly data: FingerprintData;
  readonly people: readonly JobPerson[];
}): ReactNode => {
  const jobs = jobLookup(people);
  return (
    <section id="own-numbers" className="flex min-w-0 flex-col gap-3">
      <h2 className="font-display text-lg font-semibold">{t('admin.fingerprint.ownList')}</h2>
      <ListPanel
        t={t}
        language={language}
        position={undefined}
        href={() => back}
        empty={data.numbers.length === 0 ? t('admin.fingerprint.noOwn') : undefined}
      >
        <table className="w-full text-sm">
          <Head labels={[t('admin.fingerprint.person'), t('admin.fingerprint.deviceNumber'), '']} />
          <tbody>
            {data.numbers.map((row) => (
              <tr key={row.employmentId} className="border-b border-border last:border-0">
                <td className="px-3 py-3">
                  <PersonCell job={jobs.get(row.employmentId)} employmentId={row.employmentId} />
                </td>
                <td className="px-3 py-3 font-mono" dir="ltr">
                  {row.deviceNumber}
                </td>
                <td className="px-3 py-3">
                  <form action={clearDeviceNumber} className="flex justify-end">
                    <input type="hidden" name="back" value={back} />
                    <input type="hidden" name="employmentId" value={row.employmentId} />
                    <Button type="submit" variant="outline" size="sm">
                      {t('admin.fingerprint.useEmployeeNumber')}
                    </Button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ListPanel>
    </section>
  );
};

const SetNumberForm = ({
  t,
  back,
  people,
}: Omit<FingerprintProps, 'language'> & { readonly people: readonly JobPerson[] }): ReactNode => (
  <FormCard
    title={t('admin.fingerprint.setNumber')}
    description={t('admin.fingerprint.setNumberLead')}
    action={setDeviceNumber}
    back={back}
    submitLabel={t('admin.fingerprint.save')}
  >
    <SelectInput
      name="employmentId"
      label={t('admin.fingerprint.person')}
      required
      choices={people
        .filter((person) => !person.ended)
        .map((person) => ({
          value: person.employmentId,
          label: `${person.name ?? t('admin.workSites.unnamed')} · ${person.number}`,
        }))}
    />
    <TextInput
      name="deviceNumber"
      label={t('admin.fingerprint.deviceNumber')}
      required
      dir="ltr"
      maxLength={32}
    />
  </FormCard>
);

const OwnNumbers = (
  props: FingerprintProps & {
    readonly data: FingerprintData;
    readonly people: readonly JobPerson[];
  },
): ReactNode => (
  <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
    <OwnNumbersTable {...props} />
    <SetNumberForm t={props.t} back={props.back} people={props.people} />
  </div>
);

/** The whole view. Read-only note for anybody without `attendance.policy.manage`. */
export const FingerprintDevices = async ({
  t,
  language,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly profile: SessionProfile | undefined;
}): Promise<ReactNode> => {
  if (!holds(profile, 'attendance.policy.manage')) return <ReadOnlyNote language={language} />;
  const [data, sites, people] = await Promise.all([
    apiRead<FingerprintData>('/attendance/fingerprint'),
    apiRead<WorkSitesView>('/attendance/work-sites'),
    jobPeople(language),
  ]);
  const shown = data ?? EMPTY;
  const props = { t, language, back: fingerprintBack(language) };
  const now = new Date();
  return (
    <div className="flex flex-col gap-6">
      <NumbersRule {...props} ownNumbers={shown.ownNumbers} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <KeysTable {...props} keys={shown.keys} now={now} />
        <NewKeyForm {...props} sites={(sites?.sites ?? []).filter((site) => site.active)} />
      </div>
      <UnmatchedTable {...props} data={shown} />
      <IgnoredTable {...props} data={shown} />
      {shown.ownNumbers ? <OwnNumbers {...props} data={shown} people={people} /> : null}
    </div>
  );
};
