import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type {
  PersonAddressView,
  PersonContactView,
  PersonEmergencyContactView,
  PersonProfileView,
} from '@work/people/contracts';

import {
  BilingualInput,
  CheckboxInput,
  FieldRow,
  FormCard,
  InlineAction,
  SelectInput,
  TextInput,
} from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { holds, type SessionProfile } from '../shell/session-profile';

import {
  addEmergencyContact,
  addPersonAddress,
  addPersonContact,
  closePersonContact,
  recordPersonName,
} from './person-actions';
import { textIn } from './locale';

/**
 * A person's page (walkthrough 2 Dec, F11): who they are, how to reach them, where they live and
 * who to call in an emergency, each with the form to change it for somebody allowed to.
 *
 * Only what is in force today is listed; ended values stay in People's history. A section People
 * withheld from this reader says so, rather than looking empty.
 */

export interface PersonPageProps {
  readonly t: Translate;
  readonly language: Language;
  readonly profile: PersonProfileView;
  readonly reader: SessionProfile | undefined;
  readonly back: string;
}

const current = <T extends { readonly effectiveTo?: string }>(rows: readonly T[] | undefined) =>
  (rows ?? []).filter((row) => row.effectiveTo === undefined);

const day = (value: string): string => value.slice(0, 10);

const Withheld = ({ t }: { readonly t: Translate }): ReactNode => (
  <p className="text-sm text-muted-foreground">{t('admin.person.withheld')}</p>
);

const Nothing = ({ t }: { readonly t: Translate }): ReactNode => (
  <p className="text-sm text-muted-foreground">{t('admin.person.nothingYet')}</p>
);

const ContactRow = ({
  t,
  contact,
  canManage,
  back,
}: {
  readonly t: Translate;
  readonly contact: PersonContactView;
  readonly canManage: boolean;
  readonly back: string;
}): ReactNode => (
  <li className="flex flex-wrap items-center gap-3 text-sm">
    <span className="min-w-24 text-muted-foreground">
      {t(`admin.person.channels.${contact.channel}`)} ·{' '}
      {t(`admin.person.purposes.${contact.purpose}`)}
    </span>
    <bdi dir="ltr">{contact.value}</bdi>
    {contact.isPrimary ? (
      <span className="text-xs text-muted-foreground">{t('admin.person.primary')}</span>
    ) : null}
    {canManage ? (
      <InlineAction
        action={closePersonContact}
        back={back}
        fields={{ contactId: contact.contactId, expectedVersion: String(contact.version) }}
        label={t('admin.person.stopUsing')}
      />
    ) : null}
  </li>
);

export const ContactsSection = ({ t, profile, reader, back }: PersonPageProps): ReactNode => {
  const canManage = holds(reader, 'people.contact.manage');
  const withheld = profile.withheld.includes('contacts') || profile.contacts === undefined;
  const contacts = current(profile.contacts);

  return (
    <Card className="flex flex-col gap-3 p-6">
      <h2 className="text-lg font-medium">{t('admin.person.contacts')}</h2>
      {withheld ? (
        <Withheld t={t} />
      ) : contacts.length === 0 ? (
        <Nothing t={t} />
      ) : (
        <ul className="flex flex-col gap-2">
          {contacts.map((contact) => (
            <ContactRow
              key={contact.contactId}
              t={t}
              contact={contact}
              canManage={canManage}
              back={back}
            />
          ))}
        </ul>
      )}
      {canManage ? (
        <FormCard
          title={t('admin.person.addContact')}
          action={addPersonContact}
          back={back}
          submitLabel={t('admin.person.add')}
        >
          <input type="hidden" name="personId" value={profile.person.personId} />
          <FieldRow>
            <SelectInput
              name="channel"
              label={t('admin.person.channel')}
              required
              choices={['mobile', 'email', 'phone'].map((value) => ({
                value,
                label: t(`admin.person.channels.${value}`),
              }))}
            />
            <SelectInput
              name="purpose"
              label={t('admin.person.purpose')}
              required
              choices={['personal', 'work'].map((value) => ({
                value,
                label: t(`admin.person.purposes.${value}`),
              }))}
            />
          </FieldRow>
          <TextInput name="value" label={t('admin.person.value')} required dir="ltr" />
          <CheckboxInput name="isPrimary" label={t('admin.person.makePrimary')} />
        </FormCard>
      ) : null}
    </Card>
  );
};

const addressText = (address: PersonAddressView, language: Language): string =>
  [
    ...address.lines.map((line) => textIn(line, language)),
    textIn(address.city, language),
    address.region === undefined ? undefined : textIn(address.region, language),
    address.postalCode,
    address.countryCode,
  ]
    .filter((part) => part !== undefined && part !== '')
    .join(', ');

const AddressForm = ({ t, language, profile, back }: PersonPageProps): ReactNode => (
  <FormCard
    title={t('admin.person.addAddress')}
    description={t('admin.person.addressLead')}
    action={addPersonAddress}
    back={back}
    submitLabel={t('admin.person.add')}
  >
    <input type="hidden" name="personId" value={profile.person.personId} />
    <SelectInput
      name="kind"
      label={t('admin.person.addressKind')}
      required
      choices={['residential', 'mailing'].map((value) => ({
        value,
        label: t(`admin.person.addressKinds.${value}`),
      }))}
    />
    <BilingualInput name="line" label={t('admin.person.street')} language={language} required />
    <FieldRow>
      <BilingualInput name="city" label={t('admin.person.city')} language={language} required />
      <TextInput
        name="countryCode"
        label={t('admin.person.country')}
        defaultValue="JO"
        maxLength={2}
        dir="ltr"
      />
    </FieldRow>
    <TextInput name="effectiveFrom" label={t('admin.person.from')} type="date" />
  </FormCard>
);

export const AddressesSection = (props: PersonPageProps): ReactNode => {
  const { t, language, profile, reader } = props;
  const withheld = profile.withheld.includes('addresses') || profile.addresses === undefined;
  const addresses = current(profile.addresses);

  return (
    <Card className="flex flex-col gap-3 p-6">
      <h2 className="text-lg font-medium">{t('admin.person.addresses')}</h2>
      {withheld ? (
        <Withheld t={t} />
      ) : addresses.length === 0 ? (
        <Nothing t={t} />
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {addresses.map((address) => (
            <li key={address.addressId}>
              <span className="text-muted-foreground">
                {t(`admin.person.addressKinds.${address.kind}`)}
              </span>
              {' · '}
              {addressText(address, language)}
              <span className="text-xs text-muted-foreground">
                {' '}
                ({t('admin.person.since')} {day(address.effectiveFrom)})
              </span>
            </li>
          ))}
        </ul>
      )}
      {holds(reader, 'people.address.manage') ? <AddressForm {...props} /> : null}
    </Card>
  );
};

const RELATIONSHIPS = ['spouse', 'parent', 'child', 'sibling', 'relative', 'friend'] as const;

const EmergencyRow = ({
  t,
  language,
  contact,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly contact: PersonEmergencyContactView;
}): ReactNode => (
  <li>
    {textIn(contact.name, language)}
    <span className="text-muted-foreground">
      {' '}
      · {t(`admin.person.relationships.${contact.relationshipCode}`)} ·{' '}
    </span>
    <bdi dir="ltr">{contact.telephone}</bdi>
  </li>
);

const EmergencyForm = ({ t, language, profile, back }: PersonPageProps): ReactNode => (
  <FormCard
    title={t('admin.person.addEmergency')}
    action={addEmergencyContact}
    back={back}
    submitLabel={t('admin.person.add')}
  >
    <input type="hidden" name="personId" value={profile.person.personId} />
    <BilingualInput name="name" label={t('admin.person.name')} language={language} required />
    <FieldRow>
      <SelectInput
        name="relationshipCode"
        label={t('admin.person.relationship')}
        required
        choices={RELATIONSHIPS.map((value) => ({
          value,
          label: t(`admin.person.relationships.${value}`),
        }))}
      />
      <TextInput
        name="telephone"
        label={t('admin.person.telephone')}
        type="tel"
        required
        dir="ltr"
      />
    </FieldRow>
  </FormCard>
);

export const EmergencySection = ({
  t,
  language,
  profile,
  reader,
  back,
}: PersonPageProps): ReactNode => {
  const withheld =
    profile.withheld.includes('emergencyContacts') || profile.emergencyContacts === undefined;
  const contacts = current(profile.emergencyContacts);

  return (
    <Card className="flex flex-col gap-3 p-6">
      <h2 className="text-lg font-medium">{t('admin.person.emergency')}</h2>
      {withheld ? (
        <Withheld t={t} />
      ) : contacts.length === 0 ? (
        <Nothing t={t} />
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {contacts.map((contact) => (
            <EmergencyRow
              key={contact.emergencyContactId}
              t={t}
              language={language}
              contact={contact}
            />
          ))}
        </ul>
      )}
      {holds(reader, 'people.emergency-contact.manage') ? (
        <EmergencyForm t={t} language={language} profile={profile} reader={reader} back={back} />
      ) : null}
    </Card>
  );
};

export const NameSection = ({ t, language, profile, reader, back }: PersonPageProps): ReactNode =>
  holds(reader, 'people.person.manage') ? (
    <FormCard
      title={t('admin.person.changeName')}
      description={t('admin.person.changeNameLead')}
      action={recordPersonName}
      back={back}
      submitLabel={t('admin.person.saveName')}
    >
      <input type="hidden" name="personId" value={profile.person.personId} />
      <BilingualInput
        name="legalName"
        label={t('admin.person.legalName')}
        language={language}
        required
        defaultValue={profile.person.legalName}
      />
      <TextInput name="effectiveFrom" label={t('admin.person.from')} type="date" />
    </FormCard>
  ) : null;
