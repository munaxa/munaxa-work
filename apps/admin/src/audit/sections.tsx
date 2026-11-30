import type { ReactNode } from 'react';
import { Section, TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';

import { formatDate, formatDateTime, formatMinutesAsDays } from '../shell/format';
import type { Language, Translate } from '../shell/locale';
import { nameIn } from '../shell/session-profile';

import type { DisclosureRecord, LeaveAdjustmentRecord, PayAdjustmentRecord, Trail } from './api';

/**
 * The audit screen's three trails, each a table of who did what and when, newest first as the
 * server ordered it. A trail the reader may not see says so; an empty one says nothing happened.
 */

interface TrailProps<TItem> {
  readonly t: Translate;
  readonly language: Language;
  readonly trail: Trail<TItem> | undefined;
  readonly people: ReadonlyMap<string, string>;
}

const Mono = ({ children }: { readonly children: ReactNode }): ReactNode => (
  <TD className="whitespace-nowrap font-mono text-xs text-muted-foreground">
    <bdi>{children}</bdi>
  </TD>
);

const When = ({ children }: { readonly children: ReactNode }): ReactNode => (
  <TD className="whitespace-nowrap">
    <bdi>{children}</bdi>
  </TD>
);

/** An employment shown as its person's name when the reader may know it. */
const Employment = ({
  people,
  employmentId,
}: {
  readonly people: ReadonlyMap<string, string>;
  readonly employmentId: string;
}): ReactNode => {
  const name = people.get(employmentId);
  return name === undefined ? <Mono>{employmentId}</Mono> : <TD>{name}</TD>;
};

const Frame = ({
  t,
  title,
  lead,
  trail,
  empty,
  headings,
  children,
}: {
  readonly t: Translate;
  readonly title: string;
  readonly lead: string;
  readonly trail: Trail<unknown> | undefined;
  readonly empty: string;
  readonly headings: readonly string[];
  readonly children: ReactNode;
}): ReactNode => {
  if (trail === undefined) {
    return (
      <Section title={t(title)} description={t(lead)}>
        <p className="text-sm text-muted-foreground">{t('admin.audit.withheld')}</p>
      </Section>
    );
  }
  if (trail.items.length === 0) {
    return (
      <Section title={t(title)} description={t(lead)}>
        <p className="text-sm text-muted-foreground">{t(empty)}</p>
      </Section>
    );
  }
  return (
    <Section
      title={t(title)}
      description={`${t(lead)} ${t('admin.audit.shown')
        .replace('{shown}', String(trail.items.length))
        .replace('{total}', String(trail.total))}`}
    >
      <Table>
        <THead>
          <TR>
            {headings.map((heading) => (
              <TH key={heading}>{t(heading)}</TH>
            ))}
          </TR>
        </THead>
        <TBody>{children}</TBody>
      </Table>
    </Section>
  );
};

/** Who was shown which person's government identifier. The value itself is never held. */
export const DisclosuresSection = ({
  t,
  language,
  trail,
}: TrailProps<DisclosureRecord>): ReactNode => (
  <Frame
    t={t}
    title="admin.audit.disclosures.title"
    lead="admin.audit.disclosures.lead"
    trail={trail}
    empty="admin.audit.disclosures.empty"
    headings={[
      'admin.audit.column.when',
      'admin.audit.column.who',
      'admin.audit.column.person',
      'admin.audit.column.identifier',
    ]}
  >
    {trail?.items.map((item) => {
      const actor = nameIn(item.actorName, language);
      const person = nameIn(item.personName, language);
      return (
        <TR key={item.disclosureId}>
          <When>{formatDateTime(item.disclosedAt, language)}</When>
          {actor === undefined ? <Mono>{item.actor}</Mono> : <TD>{actor}</TD>}
          {person === undefined ? <Mono>{item.personId}</Mono> : <TD>{person}</TD>}
          <TD>{item.identifierType}</TD>
        </TR>
      );
    })}
  </Frame>
);

/** Every manual change to pay, with who asked for it. */
export const PayAdjustmentsSection = ({
  t,
  language,
  trail,
  people,
}: TrailProps<PayAdjustmentRecord>): ReactNode => (
  <Frame
    t={t}
    title="admin.audit.pay.title"
    lead="admin.audit.pay.lead"
    trail={trail}
    empty="admin.audit.pay.empty"
    headings={[
      'admin.audit.column.when',
      'admin.audit.column.who',
      'admin.audit.column.employee',
      'admin.audit.column.change',
      'admin.audit.column.effective',
      'admin.audit.column.approval',
    ]}
  >
    {trail?.items.map((item) => (
      <TR key={item.adjustmentId}>
        <When>{formatDateTime(item.recordedAt, language)}</When>
        <Mono>{item.requestedBy}</Mono>
        <Employment people={people} employmentId={item.employmentId} />
        <TD>{item.adjustmentType}</TD>
        <When>{formatDate(item.effectiveFrom, language)}</When>
        <TD>{item.approvalState}</TD>
      </TR>
    ))}
  </Frame>
);

/** Every manual movement of a leave balance, with who made it and why. */
export const LeaveAdjustmentsSection = ({
  t,
  language,
  trail,
  people,
}: TrailProps<LeaveAdjustmentRecord>): ReactNode => (
  <Frame
    t={t}
    title="admin.audit.leave.title"
    lead="admin.audit.leave.lead"
    trail={trail}
    empty="admin.audit.leave.empty"
    headings={[
      'admin.audit.column.when',
      'admin.audit.column.who',
      'admin.audit.column.employee',
      'admin.audit.column.amount',
      'admin.audit.column.effective',
      'admin.audit.column.reason',
    ]}
  >
    {trail?.items.map((item) => (
      <TR key={item.adjustmentId}>
        <When>{formatDateTime(item.adjustedAt, language)}</When>
        <Mono>{item.adjustedBy}</Mono>
        <Employment people={people} employmentId={item.employmentId} />
        <TD className="whitespace-nowrap">
          <bdi dir="ltr">{formatMinutesAsDays(item.minutes, language, t)}</bdi>
        </TD>
        <When>{formatDate(item.effectiveOn, language)}</When>
        <TD>{item.reasonCode}</TD>
      </TR>
    ))}
  </Frame>
);
