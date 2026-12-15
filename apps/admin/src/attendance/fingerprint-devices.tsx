import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { WorkSitesView } from '@work/attendance/contracts';

import { apiRead } from '../shell/api-request';
import { jobLookup, jobPeople, type JobPerson } from '../shell/choices';
import { ConfirmDelete } from '../shell/confirm-delete';
import { FormCard, ReadOnlyNote, SelectInput, TextInput } from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';

import { DASH, instant } from './exact';
import {
  clearDeviceNumber,
  makeConnectionKey,
  revokeConnectionKey,
  setDeviceNumber,
  setOwnDeviceNumbers,
} from './fingerprint-actions';
import type { Language, Translate } from './locale';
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

export interface ConnectorKeyView {
  readonly id: string;
  readonly name: string;
  readonly workSiteId?: string;
  readonly hint: string;
  readonly createdAt: string;
  readonly revokedAt?: string;
  readonly lastSeenAt?: string;
  readonly lastSeenVersion?: string;
  readonly summary: Readonly<Record<string, number>>;
}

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
  }[];
  readonly numbers: readonly { readonly employmentId: string; readonly deviceNumber: string }[];
}

const EMPTY: FingerprintData = { ownNumbers: false, keys: [], unmatched: [], numbers: [] };

/** A connector that said nothing for this long is shown as not seen (the longest interval is 60). */
const WORKING_MINUTES = 70;

export const fingerprintBack = (language: Language): string =>
  `/attendance?view=devices&lang=${language}`;

interface Props {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

const KeyState = ({
  t,
  language,
  row,
  now,
}: Omit<Props, 'back'> & { readonly row: ConnectorKeyView; readonly now: Date }): ReactNode => {
  if (row.revokedAt !== undefined)
    return <Pill tone="muted">{t('admin.fingerprint.revoked')}</Pill>;
  if (row.lastSeenAt === undefined) {
    return <Pill tone="amber">{t('admin.fingerprint.neverSeen')}</Pill>;
  }
  const minutes = (now.getTime() - new Date(row.lastSeenAt).getTime()) / 60_000;
  return minutes <= WORKING_MINUTES ? (
    <Pill tone="green">{t('admin.fingerprint.working')}</Pill>
  ) : (
    <Pill tone="red">
      {t('admin.fingerprint.notSeenSince').replace('{when}', instant(row.lastSeenAt, language))}
    </Pill>
  );
};

const KeysTable = ({
  t,
  language,
  back,
  keys,
  now,
}: Props & { readonly keys: readonly ConnectorKeyView[]; readonly now: Date }): ReactNode => (
  <section id="keys" className="flex min-w-0 flex-col gap-3">
    <div className="flex flex-col gap-1">
      <h2 className="font-display text-lg font-semibold">{t('admin.fingerprint.keys')}</h2>
      <p className="text-sm text-muted-foreground">{t('admin.fingerprint.keysLead')}</p>
    </div>
    <ListPanel
      t={t}
      language={language}
      position={undefined}
      href={() => back}
      empty={keys.length === 0 ? t('admin.fingerprint.noKeys') : undefined}
    >
      <table className="w-full text-sm">
        <Head
          labels={[
            t('admin.fingerprint.site'),
            t('admin.fingerprint.key'),
            t('admin.fingerprint.connector'),
            t('admin.fingerprint.waiting'),
            t('admin.fingerprint.made'),
            '',
          ]}
        />
        <tbody>
          {keys.map((row) => (
            <tr key={row.id} className="border-b border-border last:border-0">
              <td className="px-3 py-3 font-semibold">{row.name}</td>
              <td className="px-3 py-3 font-mono whitespace-nowrap" dir="ltr">
                mxk_…{row.hint}
              </td>
              <td className="px-3 py-3">
                <span className="flex flex-col items-start gap-1">
                  <KeyState t={t} language={language} row={row} now={now} />
                  {row.lastSeenVersion === undefined ? null : (
                    <span className="text-xs text-muted-foreground">
                      {t('admin.fingerprint.version')} <bdi dir="ltr">{row.lastSeenVersion}</bdi>
                    </span>
                  )}
                </span>
              </td>
              <td className="px-3 py-3 tabular-nums">
                <bdi>{row.summary['waiting'] ?? DASH}</bdi>
              </td>
              <td className="px-3 py-3 whitespace-nowrap">{instant(row.createdAt, language)}</td>
              <td className="px-3 py-3">
                {row.revokedAt === undefined ? (
                  <span className="flex justify-end">
                    <ConfirmDelete
                      action={revokeConnectionKey}
                      fields={{ back, keyId: row.id }}
                      label={t('admin.fingerprint.revoke')}
                      title={t('admin.confirmDelete.connectionKeyTitle')}
                      message={t('admin.confirmDelete.connectionKeyMessage')}
                      confirm={t('admin.confirmDelete.yes')}
                      cancel={t('admin.confirmDelete.cancel')}
                    />
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ListPanel>
  </section>
);

const NewKeyForm = ({
  t,
  back,
  sites,
}: Omit<Props, 'language'> & { readonly sites: WorkSitesView['sites'] }): ReactNode => (
  <FormCard
    title={t('admin.fingerprint.newKey')}
    description={t('admin.fingerprint.newKeyLead')}
    action={makeConnectionKey}
    back={back}
    submitLabel={t('admin.fingerprint.newKeySubmit')}
  >
    <TextInput name="name" label={t('admin.fingerprint.site')} required maxLength={120} />
    {sites.length === 0 ? null : (
      <SelectInput
        name="workSiteId"
        label={t('admin.fingerprint.workSite')}
        choices={sites.map((site) => ({ value: site.id, label: site.name }))}
        hint={t('admin.fingerprint.workSiteHint')}
      />
    )}
  </FormCard>
);

const UnmatchedTable = ({
  t,
  language,
  back,
  data,
}: Props & { readonly data: FingerprintData }): ReactNode => {
  const sites = new Map(data.keys.map((row) => [row.id, row.name]));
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
        empty={data.unmatched.length === 0 ? t('admin.fingerprint.noUnmatched') : undefined}
      >
        <table className="w-full text-sm">
          <Head
            labels={[
              t('admin.fingerprint.deviceNumber'),
              t('admin.fingerprint.nameOnDevice'),
              t('admin.fingerprint.site'),
              t('admin.fingerprint.punchesWaiting'),
              t('admin.fingerprint.lastSeen'),
            ]}
          />
          <tbody>
            {data.unmatched.map((row) => (
              <tr key={row.id} className="border-b border-border last:border-0">
                <td className="px-3 py-3 font-mono" dir="ltr">
                  {row.number}
                </td>
                <td className="px-3 py-3">{row.nameOnDevice ?? DASH}</td>
                <td className="px-3 py-3">{sites.get(row.keyId) ?? DASH}</td>
                <td className="px-3 py-3 tabular-nums">
                  <Pill tone={row.punches > 0 ? 'amber' : 'muted'}>
                    <bdi>{row.punches}</bdi>
                  </Pill>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">{instant(row.lastSeenAt, language)}</td>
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
}: Omit<Props, 'language'> & { readonly ownNumbers: boolean }): ReactNode => (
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

const OwnNumbers = ({
  t,
  language,
  back,
  data,
  people,
}: Props & {
  readonly data: FingerprintData;
  readonly people: readonly JobPerson[];
}): ReactNode => {
  const jobs = jobLookup(people);
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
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
            <Head
              labels={[t('admin.fingerprint.person'), t('admin.fingerprint.deviceNumber'), '']}
            />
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
          inputMode="numeric"
          maxLength={20}
        />
      </FormCard>
    </div>
  );
};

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
      {shown.ownNumbers ? <OwnNumbers {...props} data={shown} people={people} /> : null}
    </div>
  );
};
