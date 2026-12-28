import type { ReactNode } from 'react';
import type { BankAccountView } from '@work/payroll/contracts';

import { FieldRow, TextInput } from '../shell/form-kit';
import { formatDate } from '../shell/format';
import type { Language, Translate } from '../shell/locale';
import { holds } from '../shell/session-profile';
import type { JordanProfile } from '../payroll/statutory';

import { saveDocuments } from './personal-actions';
import type { PersonalProps } from './personal-identity';
import {
  ChangePanel,
  InfoBox,
  InfoRows,
  identifierHidden,
  identifierOf,
  shownNumber,
  type Row,
} from './personal-parts';

/**
 * Social security, tax and bank, and the papers of somebody who is not Jordanian (owner 22 Dec
 * 2026). The numbers are People's identifiers, changed here; the tax and Social Security details
 * and the bank account belong to the job's payroll profile, read here and changed on the Pay tab.
 */

const FOREIGN = ['passport', 'work-permit', 'residence-permit'] as const;

/** A number and the field that changes it, with its expiry when it has one. */
const NumberFields = ({
  t,
  type,
  props,
  expiry,
}: {
  readonly t: Translate;
  readonly type: string;
  readonly props: PersonalProps;
  readonly expiry: boolean;
}): ReactNode => {
  const held = identifierOf(props.profile, type);
  return (
    <fieldset className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <legend className="px-1 text-sm font-semibold">
        {t(`admin.personal.documents.${type}`)}
      </legend>
      <input type="hidden" name="identifierType" value={type} />
      {Object.entries(identifierHidden(type, held)).map(([name, value]) =>
        value === undefined ? null : <input key={name} type="hidden" name={name} value={value} />,
      )}
      <FieldRow>
        <TextInput
          name={`${type}.value`}
          label={t('admin.personal.newNumber')}
          hint={
            held === undefined
              ? t('admin.personal.numberHintNew')
              : t('admin.personal.numberHint').replace('{number}', shownNumber(held) ?? '')
          }
          dir="ltr"
        />
        {expiry ? (
          <TextInput
            name={`${type}.expiresOn`}
            type="date"
            label={t('admin.personal.expiresOn')}
            {...(held?.expiresOn === undefined ? {} : { defaultValue: held.expiresOn })}
          />
        ) : null}
      </FieldRow>
    </fieldset>
  );
};

const numberWithExpiry = (props: PersonalProps, type: string, language: Language) => {
  const held = identifierOf(props.profile, type);
  const number = shownNumber(held);
  if (number === undefined) return undefined;
  return held?.expiresOn === undefined
    ? number
    : `${number} · ${props.t('admin.personal.expires')} ${formatDate(held.expiresOn, language)}`;
};

/** The number, the payroll profile's Social Security and tax facts, and the bank account. */
const socialSecurityRows = (
  props: PersonalProps,
  payroll: JordanProfile | undefined,
  bank: BankAccountView | undefined,
): readonly Row[] => {
  const { t, profile } = props;
  const yesNo = (value: boolean | undefined): string | undefined =>
    value === undefined ? undefined : t(value ? 'admin.personal.yes' : 'admin.personal.no');
  return [
    {
      label: t('admin.personal.documents.social-security-number'),
      value: shownNumber(identifierOf(profile, 'social-security-number')),
      ltr: true,
    },
    {
      label: t('admin.statutory.sscCategory'),
      value:
        payroll === undefined
          ? undefined
          : t(`admin.statutory.sscCategoryValue.${payroll.ssc.category}`),
    },
    {
      label: t('admin.personal.insuredBefore2010'),
      value: yesNo(payroll?.ssc.insuredBefore20100501),
    },
    {
      label: t('admin.personal.taxResidency'),
      value: payroll === undefined ? undefined : t(`admin.personal.residency.${payroll.residency}`),
    },
    {
      label: t('admin.personal.bank'),
      value:
        bank === undefined
          ? undefined
          : [bank.bankName, bank.branchName, bank.accountNumber, bank.iban]
              .filter(Boolean)
              .join(' · '),
      ltr: true,
    },
  ];
};

export const SocialSecurityBox = ({
  payroll,
  bank,
  payHref,
  ...props
}: PersonalProps & {
  /** The job's payroll profile; undefined when there is no job or it cannot be read. */
  readonly payroll: JordanProfile | undefined;
  readonly bank: BankAccountView | undefined;
  /** The Pay tab, where the payroll profile and the bank account are changed. */
  readonly payHref: string | undefined;
}): ReactNode => {
  const { t, profile, reader, back } = props;
  return (
    <InfoBox
      id="social-security"
      icon="layers"
      title={t('admin.personal.socialSecurity')}
      change={
        holds(reader, 'people.identifier.manage') ? (
          <ChangePanel
            t={t}
            title={t('admin.personal.socialSecurity')}
            action={saveDocuments}
            hidden={{ back, personId: profile.person.personId }}
          >
            <NumberFields t={t} type="social-security-number" props={props} expiry={false} />
          </ChangePanel>
        ) : undefined
      }
    >
      <InfoRows t={t} rows={socialSecurityRows(props, payroll, bank)} />
      {payHref === undefined ? null : (
        <a href={payHref} className="w-fit text-sm underline underline-offset-4">
          {t('admin.personal.changeOnPay')}
        </a>
      )}
    </InfoBox>
  );
};

export const ForeignBox = (props: PersonalProps): ReactNode => {
  const { t, language, profile, reader, back } = props;
  return (
    <InfoBox
      id="foreign"
      icon="globe"
      title={t('admin.personal.foreign')}
      change={
        holds(reader, 'people.identifier.manage') ? (
          <ChangePanel
            t={t}
            title={t('admin.personal.foreign')}
            action={saveDocuments}
            wide
            hidden={{ back, personId: profile.person.personId }}
          >
            {FOREIGN.map((type) => (
              <NumberFields key={type} t={t} type={type} props={props} expiry />
            ))}
          </ChangePanel>
        ) : undefined
      }
    >
      <InfoRows
        t={t}
        rows={FOREIGN.map((type) => ({
          label: t(`admin.personal.documents.${type}`),
          value: numberWithExpiry(props, type, language),
        }))}
      />
    </InfoBox>
  );
};
