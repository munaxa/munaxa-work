import type { ReactNode } from 'react';
import type { WorkSitesView } from '@work/attendance/contracts';

import { ConfirmDelete } from '../shell/confirm-delete';
import { FormCard, SelectInput, TextInput } from '../shell/form-kit';

import { DASH, instant } from './exact';
import { makeConnectionKey, revokeConnectionKey } from './fingerprint-actions';
import type { Language, Translate } from './locale';
import { Head, ListPanel, Pill } from './view-frame';

/** Attendance > Fingerprint devices: the connection keys, one per site (15 Dec 2026). */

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

export interface FingerprintProps {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

/** A connector that said nothing for this long is shown as not seen (the longest interval is 60). */
const WORKING_MINUTES = 70;

const KeyState = ({
  t,
  language,
  row,
  now,
}: Omit<FingerprintProps, 'back'> & {
  readonly row: ConnectorKeyView;
  readonly now: Date;
}): ReactNode => {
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

const KeyRow = ({
  t,
  language,
  back,
  row,
  now,
}: FingerprintFingerprintProps & {
  readonly row: ConnectorKeyView;
  readonly now: Date;
}): ReactNode => (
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
);

export const KeysTable = ({
  t,
  language,
  back,
  keys,
  now,
}: FingerprintProps & {
  readonly keys: readonly ConnectorKeyView[];
  readonly now: Date;
}): ReactNode => (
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
            <KeyRow key={row.id} t={t} language={language} back={back} row={row} now={now} />
          ))}
        </tbody>
      </table>
    </ListPanel>
  </section>
);

export const NewKeyForm = ({
  t,
  back,
  sites,
}: Omit<FingerprintProps, 'language'> & { readonly sites: WorkSitesView['sites'] }): ReactNode => (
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
