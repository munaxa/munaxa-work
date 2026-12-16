import type { ReactNode } from 'react';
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
  InlineAction,
  SelectInput,
  TextInput,
} from '../shell/form-kit';
import { formatDate } from '../shell/format';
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
import { OpenForm, ProfileSection, opener } from './profile-section';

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
  /** The form the page was opened with (`?add=`), shown open in its section (16 Dec 2026). */
  readonly adding?: string | undefined;
}

const current = <T extends { readonly effectiveTo?: string }>(rows: readonly T[] | undefined) =>
  (rows ?? []).filter((row) => row.effectiveTo === undefined);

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
  <li className="flex items-center justify-between gap-3 border-t border-border py-3 text-sm first:border-t-0 first:pt-0">
    <span className="flex min-w-0 flex-col">
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        {t(`admin.person.channels.${contact.channel}`)} ·{' '}
        {t(`admin.person.purposes.${contact.purpose}`)}
        {contact.isPrimary ? (
          <span className="work-pill-success rounded-full px-2 py-0.5 text-[11px] font-semibold">
            {t('admin.person.primary')}
          </span>
        ) : null}
      </span>
      <bdi dir="ltr" className="font-semibold [overflow-wrap:anywhere]">
        {contact.value}
      </bdi>
    </span>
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

const ContactForm = ({
  t,
  profile,
  back,
}: Pick<PersonPageProps, 't' | 'profile' | 'back'>): ReactNode => (
  <OpenForm t={t} action={addPersonContact} back={back} submitLabel={t('admin.person.add')}>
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
  </OpenForm>
);

export const ContactsSection = ({
  t,
  profile,
  reader,
  back,
  adding,
}: PersonPageProps): ReactNode => {
  const canManage = holds(reader, 'people.contact.manage');
  const withheld = profile.withheld.includes('contacts') || profile.contacts === undefined;
  const contacts = current(profile.contacts);
  const open = canManage && adding === 'contact';

  return (
    <ProfileSection
      id="contact"
      icon="phone"
      title={t('admin.person.contacts')}
      open={open}
      openLabel={canManage ? `+ ${t('admin.person.add')}` : undefined}
      openTitle={t('admin.person.addContact')}
      openHref={opener(back, 'contact')}
    >
      {withheld ? (
        <Withheld t={t} />
      ) : contacts.length === 0 ? (
        <Nothing t={t} />
      ) : (
        <ul className="flex flex-col">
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
      {open ? <ContactForm t={t} profile={profile} back={back} /> : null}
    </ProfileSection>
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
  <OpenForm
    t={t}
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
  </OpenForm>
);

export const AddressesSection = (props: PersonPageProps): ReactNode => {
  const { t, language, profile, reader, back, adding } = props;
  const withheld = profile.withheld.includes('addresses') || profile.addresses === undefined;
  const addresses = current(profile.addresses);
  const canManage = holds(reader, 'people.address.manage');

  return (
    <ProfileSection
      id="address"
      icon="mapPin"
      title={t('admin.person.addresses')}
      open={canManage && adding === 'address'}
      openLabel={canManage ? `+ ${t('admin.person.add')}` : undefined}
      openTitle={t('admin.person.addAddress')}
      openHref={opener(back, 'address')}
    >
      {withheld ? (
        <Withheld t={t} />
      ) : addresses.length === 0 ? (
        <Nothing t={t} />
      ) : (
        <ul className="flex flex-col text-sm">
          {addresses.map((address) => (
            <li
              key={address.addressId}
              className="flex flex-col border-t border-border py-3 first:border-t-0 first:pt-0"
            >
              <span className="text-xs text-muted-foreground">
                {t(`admin.person.addressKinds.${address.kind}`)} · {t('admin.person.since')}{' '}
                <bdi>{formatDate(address.effectiveFrom, language)}</bdi>
              </span>
              <span className="font-semibold">{addressText(address, language)}</span>
            </li>
          ))}
        </ul>
      )}
      {canManage && adding === 'address' ? <AddressForm {...props} /> : null}
    </ProfileSection>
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
  <li className="flex items-center justify-between gap-3 border-t border-border py-3 first:border-t-0 first:pt-0">
    <span className="flex flex-col">
      <span className="text-xs text-muted-foreground">
        {t(`admin.person.relationships.${contact.relationshipCode}`)}
      </span>
      <span className="font-semibold">{textIn(contact.name, language)}</span>
    </span>
    <bdi dir="ltr" className="font-semibold">
      {contact.telephone}
    </bdi>
  </li>
);

const EmergencyForm = ({ t, language, profile, back }: PersonPageProps): ReactNode => (
  <OpenForm t={t} action={addEmergencyContact} back={back} submitLabel={t('admin.person.add')}>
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
  </OpenForm>
);

export const EmergencySection = ({
  t,
  language,
  profile,
  reader,
  back,
  adding,
}: PersonPageProps): ReactNode => {
  const withheld =
    profile.withheld.includes('emergencyContacts') || profile.emergencyContacts === undefined;
  const contacts = current(profile.emergencyContacts);
  const canManage = holds(reader, 'people.emergency-contact.manage');

  return (
    <ProfileSection
      id="emergency"
      icon="heartPulse"
      title={t('admin.person.emergency')}
      open={canManage && adding === 'emergency'}
      openLabel={canManage ? `+ ${t('admin.person.add')}` : undefined}
      openTitle={t('admin.person.addEmergency')}
      openHref={opener(back, 'emergency')}
    >
      {withheld ? (
        <Withheld t={t} />
      ) : contacts.length === 0 ? (
        <Nothing t={t} />
      ) : (
        <ul className="flex flex-col text-sm">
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
      {canManage && adding === 'emergency' ? (
        <EmergencyForm t={t} language={language} profile={profile} reader={reader} back={back} />
      ) : null}
    </ProfileSection>
  );
};

/** The legal name in force, and the form to correct or change it (owner pick 16 Dec 2026). */
export const NameSection = ({
  t,
  language,
  profile,
  reader,
  back,
  adding,
}: PersonPageProps): ReactNode => {
  const canManage = holds(reader, 'people.person.manage');
  const open = canManage && adding === 'name';
  const { legalName } = profile.person;
  return (
    <ProfileSection
      id="name"
      icon="idCard"
      title={t('admin.person.legalName')}
      open={open}
      openLabel={canManage ? t('admin.person.card.change') : undefined}
      openTitle={t('admin.person.changeName')}
      openHref={opener(back, 'name')}
    >
      <div className="flex flex-col text-sm">
        <span className="text-xs text-muted-foreground">
          {t('admin.person.card.bothLanguages')}
        </span>
        <span className="font-semibold">
          {[legalName.en, legalName.ar].filter(Boolean).join(' · ')}
        </span>
      </div>
      {open ? (
        <OpenForm
          t={t}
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
        </OpenForm>
      ) : null}
    </ProfileSection>
  );
};
