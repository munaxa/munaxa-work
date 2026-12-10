import type { ReactNode } from 'react';

import type { IconName } from '../shell/icons';
import { Empty, Panel } from '../shell/page-parts';

import { named, type Language, type Translate } from '../shell/locale';
import type { MyProfile } from '../leave/views';
import type { OwnProfile } from './views';

/** One labelled value; nothing is shown for a value that is not recorded. */
const Row = ({
  term,
  value,
}: {
  readonly term: string;
  readonly value: string | undefined;
}): ReactNode =>
  value === undefined || value === '' ? null : (
    <div className="flex flex-col gap-0.5 rounded-lg px-4 py-2.5 odd:bg-muted/60 sm:flex-row sm:gap-4">
      <dt className="sm:w-48">{term}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );

interface Props {
  readonly profile: MyProfile;
  readonly own: OwnProfile | undefined;
  readonly t: Translate;
  readonly language: Language;
}

/**
 * The reader's own record as HR keeps it: work details, how to reach them, where they live and who
 * to call in an emergency. Read only: a change is asked of HR, and the page says so.
 */
export const ProfileCards = (props: Props): ReactNode => (
  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
    <WorkCard {...props} />
    <ContactsCard {...props} />
    <AddressCard {...props} />
    <EmergencyCard {...props} />
  </div>
);

const Titled = ({
  icon,
  title,
  children,
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly children: ReactNode;
}): ReactNode => (
  <Panel icon={icon} title={title}>
    {children}
  </Panel>
);

const WorkCard = ({ profile, own, t, language }: Props): ReactNode => (
  <Titled icon="briefcase" title={t('profile.work')}>
    <dl>
      <Row term={t('profile.name')} value={named(profile.employment?.name, language)} />
      <Row term={t('home.employeeNumber')} value={profile.employment?.employmentNumber} />
      <Row term={t('home.personNumber')} value={own?.personNumber} />
      <Row term={t('home.yourManager')} value={named(profile.manager?.name, language)} />
      <Row term={t('profile.legalName')} value={named(own?.legalName, language)} />
    </dl>
  </Titled>
);

const ContactsCard = ({ own, t }: Props): ReactNode => (
  <Titled icon="mail" title={t('profile.contacts')}>
    {own === undefined || own.contacts.length === 0 ? (
      <Empty>{t('profile.none')}</Empty>
    ) : (
      <dl>
        {own.contacts.map((contact) => (
          <Row
            key={`${contact.channel}-${contact.value}`}
            term={`${translated(t, `profile.channels.${contact.channel}`, contact.channel)}${
              contact.isPrimary ? ` · ${t('profile.primary')}` : ''
            }`}
            value={contact.value}
          />
        ))}
      </dl>
    )}
  </Titled>
);

const AddressCard = ({ own, t, language }: Props): ReactNode => (
  <Titled icon="mapPin" title={t('profile.addresses')}>
    {own === undefined || own.addresses.length === 0 ? (
      <Empty>{t('profile.none')}</Empty>
    ) : (
      <ul className="flex flex-col gap-2">
        {own.addresses.map((address, index) => (
          <li
            key={`${address.kind}-${String(index)}`}
            className="rounded-lg bg-muted/60 px-4 py-2.5"
          >
            {[
              ...address.lines.map((line) => named(line, language)),
              named(address.city, language),
              named(address.region, language),
              address.postalCode,
              address.countryCode,
            ]
              .filter((part) => part !== undefined && part !== '')
              .join(', ')}
          </li>
        ))}
      </ul>
    )}
  </Titled>
);

const EmergencyCard = ({ own, t, language }: Props): ReactNode => (
  <Titled icon="phone" title={t('profile.emergency')}>
    {own === undefined || own.emergencyContacts.length === 0 ? (
      <Empty>{t('profile.none')}</Empty>
    ) : (
      <dl>
        {own.emergencyContacts.map((contact) => (
          <Row
            key={`${contact.telephone}-${String(contact.priority)}`}
            term={named(contact.name, language) ?? '—'}
            value={contact.telephone}
          />
        ))}
      </dl>
    )}
  </Titled>
);

const translated = (t: Translate, key: string, fallback: string): string => {
  const text = t(key);
  return text === key ? fallback : text;
};
