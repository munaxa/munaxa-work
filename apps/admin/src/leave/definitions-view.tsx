import type { ReactNode } from 'react';
import type { LeavePolicyView, LeaveTypeView } from '@work/leave/contracts';

import { Head, ListPanel, Pill, type PillTone } from '../attendance/view-frame';
import type { SessionProfile } from '../shell/session-profile';
import { holds } from '../shell/session-profile';
import { UiIcon } from '../shell/ui-icons';

import { stepsText } from './approval-steps';
import { leaveTabHref } from './leave-frame';
import { nameIn, type Language } from './locale';
import { ColorChip } from './palette';

/**
 * Leave > Leave types and Leave > Policies (owner, 10 Dec 2026: every Leave page in the one design):
 * the same table panel and pills as Requests. Changing a type or a rule stays on Leave setup, which
 * a button here opens for whoever may change them.
 */

type Translate = (key: string) => string;

const STATUS_TONE: Readonly<Record<string, PillTone>> = {
  published: 'green',
  draft: 'amber',
  superseded: 'muted',
  retired: 'muted',
};

const StatusPill = ({
  t,
  status,
}: {
  readonly t: Translate;
  readonly status: string;
}): ReactNode => (
  <Pill tone={STATUS_TONE[status] ?? 'muted'}>{t(`leave.definition.${status}`)}</Pill>
);

const Cell = ({ children }: { readonly children: ReactNode }): ReactNode => (
  <td className="px-3 py-3">{children}</td>
);

/** What the panel says instead of a table: unavailable, or nothing yet. */
const emptyOf = (
  t: Translate,
  items: readonly unknown[] | undefined,
  none: string,
): string | undefined =>
  items === undefined
    ? t('admin.leaveFrame.unavailable')
    : items.length === 0
      ? t(none)
      : undefined;

const yes = (t: Translate, value: boolean): string =>
  t(value ? 'admin.leaveFrame.yes' : 'admin.leaveFrame.no');

/** "Change on Leave setup", for those who may. */
const SetupLink = ({
  t,
  language,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly profile: SessionProfile | undefined;
}): ReactNode =>
  holds(profile, 'leave.policy.manage') ? (
    <a
      href={leaveTabHref('setup', language)}
      className="inline-flex h-11 w-fit items-center gap-2 self-end rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
    >
      <UiIcon name="switch" size={18} />
      {t('admin.leaveFrame.changeOnSetup')}
    </a>
  ) : null;

export const TypesView = ({
  t,
  language,
  types,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly types: readonly LeaveTypeView[] | undefined;
  readonly profile: SessionProfile | undefined;
}): ReactNode => (
  <div className="flex flex-col gap-4">
    <SetupLink t={t} language={language} profile={profile} />
    <ListPanel
      t={t}
      language={language}
      position={undefined}
      href={() => leaveTabHref('types', language)}
      empty={emptyOf(t, types, 'leave.label.noTypes')}
    >
      <table className="w-full text-sm">
        <Head
          labels={[
            t('leave.label.name'),
            t('leave.label.unit'),
            t('admin.leaveFrame.accrues'),
            t('admin.leaveFrame.needsDocument'),
            t('leave.label.status'),
          ]}
        />
        <tbody>
          {(types ?? [])
            .filter((type) => type.status !== 'superseded')
            .map((type) => (
              <tr key={type.leaveTypeId} className="border-b border-border last:border-0">
                <Cell>
                  <span className="flex flex-col gap-1">
                    <ColorChip
                      label={nameIn(type.name, language)}
                      seed={nameIn(type.name, language)}
                    />
                    <bdi className="text-xs text-muted-foreground">{type.code}</bdi>
                  </span>
                </Cell>
                <Cell>{t(`leave.unit.${type.unit}`)}</Cell>
                <Cell>{yes(t, type.accrues)}</Cell>
                <Cell>{yes(t, type.requiresAttachment)}</Cell>
                <Cell>
                  <StatusPill t={t} status={type.status} />
                </Cell>
              </tr>
            ))}
        </tbody>
      </table>
    </ListPanel>
  </div>
);

export const PoliciesView = ({
  t,
  language,
  policies,
  typeNames,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly policies: readonly LeavePolicyView[] | undefined;
  readonly typeNames: ReadonlyMap<string, string>;
  readonly profile: SessionProfile | undefined;
}): ReactNode => (
  <div className="flex flex-col gap-4">
    <SetupLink t={t} language={language} profile={profile} />
    <ListPanel
      t={t}
      language={language}
      position={undefined}
      href={() => leaveTabHref('policies', language)}
      empty={emptyOf(t, policies, 'leave.label.noPolicies')}
    >
      <table className="w-full text-sm">
        <Head
          labels={[
            t('leave.label.name'),
            t('leave.label.leaveType'),
            t('admin.leaveFrame.inForceFrom'),
            t('leave.label.accrualMethod'),
            t('admin.leaveFrame.whoApproves'),
            t('leave.label.status'),
          ]}
        />
        <tbody>
          {(policies ?? []).map((policy) => (
            <tr key={policy.leavePolicyId} className="border-b border-border last:border-0">
              <Cell>
                <span className="font-semibold">{nameIn(policy.name, language)}</span>
              </Cell>
              <Cell>{typeNames.get(policy.leaveTypeId) ?? '—'}</Cell>
              <Cell>
                <bdi className="tabular-nums">{policy.effectiveFrom}</bdi>
              </Cell>
              <Cell>{t(`leave.accrual.${policy.accrualMethod}`)}</Cell>
              <Cell>{stepsText(t, policy.approvalSteps)}</Cell>
              <Cell>
                <StatusPill t={t} status={policy.status} />
              </Cell>
            </tr>
          ))}
        </tbody>
      </table>
    </ListPanel>
  </div>
);
