import type { ReactNode } from 'react';

import { formatDate } from '../shell/format';
import type { Language, Translate } from '../shell/locale';
import { StatusPill, type PillTone } from '../shell/page-parts';
import { PersonAvatar } from '../shell/person-avatar';
import { nameIn } from '../shell/session-profile';

import type { Member } from './api';

/**
 * The person's card beside their roles (owner pick 16 Dec 2026, design A), shaped like the side
 * profile card of the employee page (work#178) so the two pages read as one: the circle, the name,
 * what they sign in with, whether their membership is active, their job title and when they joined.
 * Everything here was already on the page; it is only gathered in one place.
 */

const TONE: Readonly<Record<string, PillTone>> = {
  active: 'success',
  suspended: 'warning',
  ended: 'muted',
  invited: 'muted',
};

const Fact = ({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode => (
  <div className="flex items-center justify-between gap-3 border-t border-border py-3 text-sm">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="text-end font-semibold">{children}</dd>
  </div>
);

const Facts = ({
  t,
  language,
  member,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly member: Member | undefined;
}): ReactNode => {
  const jobTitle = member?.jobTitle === undefined ? undefined : nameIn(member.jobTitle, language);
  const joinedAt = member?.joinedAt;
  if (jobTitle === undefined && joinedAt === undefined) return null;
  return (
    <dl className="mt-3 w-full text-start">
      {jobTitle === undefined ? null : (
        <Fact label={t('admin.roles.jobTitle')}>
          <bdi>{jobTitle}</bdi>
        </Fact>
      )}
      {joinedAt === undefined ? null : (
        <Fact label={t('admin.roles.joined')}>
          <bdi>{formatDate(joinedAt, language)}</bdi>
        </Fact>
      )}
    </dl>
  );
};

export const MemberCard = ({
  t,
  language,
  title,
  identifier,
  member,
}: {
  readonly t: Translate;
  readonly language: Language;
  /** The name to show, or "Member" when the description was refused. */
  readonly title: string;
  /** What they sign in with, as the page header showed it before. */
  readonly identifier: string | undefined;
  readonly member: Member | undefined;
}): ReactNode => (
  <div className="work-panel flex flex-col items-center gap-2 rounded-2xl border border-border bg-card p-6 text-center">
    <PersonAvatar personId={undefined} photoReference={undefined} name={title} size="lg" />
    <h1 className="font-display mt-2 text-2xl font-bold">{title}</h1>
    <p className="text-sm text-muted-foreground">
      {identifier === undefined ? t('admin.roles.memberLead') : <bdi>{identifier}</bdi>}
    </p>
    {member === undefined ? null : (
      <StatusPill tone={TONE[member.status] ?? 'muted'}>
        {t(`admin.roles.memberStatus.${member.status}`)}
      </StatusPill>
    )}
    <Facts t={t} language={language} member={member} />
  </div>
);
