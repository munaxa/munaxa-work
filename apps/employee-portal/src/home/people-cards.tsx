import { Card } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { named, type Language, type Translate } from '../shell/locale';
import type { MyProfile } from '../leave/views';
import type { OwnProfile } from '../profile/views';

/** Up to two initials, for the round badge beside a name. */
export const initialsOf = (name: string | undefined): string =>
  (name ?? '')
    .split(/\s+/)
    .filter((part) => part !== '')
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || '·';

const Initials = ({
  name,
  large = false,
}: {
  readonly name: string | undefined;
  readonly large?: boolean;
}): ReactNode => (
  <span
    aria-hidden="true"
    className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${
      large
        ? 'size-16 bg-white text-xl text-primary-foreground'
        : 'size-11 bg-primary/10 text-primary'
    }`}
  >
    {initialsOf(name)}
  </span>
);

const primary = (profile: OwnProfile | undefined, channel: string): string | undefined =>
  (
    profile?.contacts.find((contact) => contact.channel === channel && contact.isPrimary) ??
    profile?.contacts.find((contact) => contact.channel === channel)
  )?.value;

/**
 * Who the reader is and who their manager is, at the top of the home page (owner ask 7 Dec 2026:
 * "the home page should show employee information and his manager, like a dashboard").
 */
export const PeopleCards = ({
  profile,
  own,
  t,
  language,
}: {
  readonly profile: MyProfile;
  readonly own: OwnProfile | undefined;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
    <YouCard profile={profile} own={own} t={t} language={language} />
    <ManagerCard profile={profile} t={t} language={language} />
  </div>
);

const YouCard = ({
  profile,
  own,
  t,
  language,
}: {
  readonly profile: MyProfile;
  readonly own: OwnProfile | undefined;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const name = named(profile.employment?.name, language);
  const facts: readonly (readonly [string, string | undefined])[] = [
    [t('home.employeeNumber'), profile.employment?.employmentNumber],
    [t('home.personNumber'), own?.personNumber],
    [t('home.email'), primary(own, 'email')],
    [t('home.phone'), primary(own, 'phone') ?? primary(own, 'mobile')],
  ];

  return (
    <section
      aria-label={t('home.aboutYou')}
      className="dark work-band flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center lg:col-span-2"
    >
      <Initials name={name} large />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm opacity-80">{t('home.welcome')}</p>
        <h1 className="truncate text-2xl font-bold">{name ?? t('portal.greetingAnonymous')}</h1>
        <dl className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {facts.map(([term, value]) =>
            value === undefined ? null : <Fact key={term} term={term} value={value} />,
          )}
        </dl>
      </div>
    </section>
  );
};

const ManagerCard = ({
  profile,
  t,
  language,
}: {
  readonly profile: MyProfile;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const managerName = named(profile.manager?.name, language);

  return (
    <Card className="flex flex-col gap-3 p-5">
      <p className="text-xs font-semibold tracking-wide text-primary uppercase">
        {t('home.yourManager')}
      </p>
      {managerName === undefined ? (
        <p className="text-sm text-muted-foreground">{t('portal.noManager')}</p>
      ) : (
        <div className="flex items-center gap-3">
          <Initials name={managerName} />
          <div className="min-w-0">
            <p className="truncate font-semibold">{managerName}</p>
            <p className="text-sm text-muted-foreground">
              {profile.manager?.employmentNumber ?? ''}
            </p>
          </div>
        </div>
      )}
      {profile.directReports > 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('home.youManage', { count: String(profile.directReports) })}
        </p>
      ) : null}
    </Card>
  );
};

const Fact = ({ term, value }: { readonly term: string; readonly value: string }): ReactNode => (
  <div className="flex gap-1.5">
    <dt className="opacity-75">{term}</dt>
    <dd className="font-semibold" dir="ltr">
      {value}
    </dd>
  </div>
);
