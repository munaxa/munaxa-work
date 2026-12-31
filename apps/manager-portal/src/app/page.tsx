import { Alert } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { cookies } from 'next/headers';

import { apiGet, signInUrl, type ApiOutcome } from '../shell/api';
import { AccessState, type AccessProblem } from '../shell/access-state';
import { BASE_PATH } from '../shell/base-path';
import { Icon } from '../shell/icons';
import { isLanguage, named, translator, type Language, type Translate } from '../shell/locale';
import { Empty, PageBanner, Panel } from '../shell/page-parts';
import { SearchBox } from '../shell/search-box';
import { PLATFORM_SESSION_COOKIE, accessTokenIssuedAt } from '../shell/session';
import { SessionKeepAlive } from '../shell/session-keep-alive';
import { TeamFrame, menuSearchEntries } from '../shell/team-frame';
import { WaitingBell } from '../shell/waiting-bell';
import { TeamClaims } from '../team/claims';
import { TeamRequests } from '../team/requests';
import { WaitingPanel } from '../team/waiting-panel';
import { isManagersClaim, isManagersLeave, waitingItems } from '../team/waiting';
import type {
  ClaimView,
  EmploymentSummary,
  LeaveRequestView,
  LeaveTypeView,
  Paged,
} from '../team/views';

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const problemOf = (outcome: ApiOutcome<unknown>): AccessProblem | undefined => {
  switch (outcome.kind) {
    case 'ok':
      return undefined;
    case 'unauthenticated':
    case 'no-membership':
    case 'forbidden':
      return outcome.kind;
    default:
      return 'unavailable';
  }
};

/**
 * How much of each list the home page draws (2026-12-13 speed audit, item 9). Every waiting item
 * carries two decision forms, and a long team made the page heavy to send and slow to show; the
 * rest is one press away ("Show all", or the person's own page). The waiting list's own limit is
 * in team/waiting-panel.tsx.
 */
const OTHER_CLAIMS_SHOWN = 10;
const OTHER_LEAVE_SHOWN = 10;

const itemsOf = <TItem,>(outcome: ApiOutcome<Paged<TItem>>): readonly TItem[] =>
  outcome.kind === 'ok' ? outcome.value.items : [];

/**
 * A reason from the address bar, shown only when it is one of our own catalogue keys. Anything
 * else is dropped, so a crafted link cannot put its own words inside a trusted alert.
 */
const knownReason = (reason: string | undefined, t: Translate): string => {
  if (reason === undefined || !/^[a-z]+(\.[a-z_]+)+$/.test(reason)) return '';
  const text = t(reason);

  return text === reason ? '' : text;
};

const Notice = ({
  notice,
  reason,
  t,
}: {
  readonly notice: string | undefined;
  readonly reason: string | undefined;
  readonly t: Translate;
}): ReactNode => {
  if (notice === 'approved' || notice === 'rejected') {
    return <Alert tone="success" title={t(`team.notices.${notice}`)} />;
  }
  if (notice === 'failed') {
    return <Alert tone="danger" title={t('team.failed', { reason: knownReason(reason, t) })} />;
  }
  return null;
};

/**
 * The line manager's page (redesign after the owner's mockups, 10 Dec 2026): pick one person of
 * the team or see everybody, what waits for the manager's decision with its count, the team's
 * overtime and expense claims, and their other leave requests. Every read is a team route that
 * resolves "my team" from the session on the server; choosing a person only narrows what was read.
 */
const HomePage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = translator(language);
  const [members, profile, session] = await Promise.all([
    apiGet<Paged<EmploymentSummary>>('/my-team/leave/members'),
    apiGet<{ readonly employment?: EmploymentSummary }>('/me/leave/profile'),
    apiGet<{ readonly severalOrganisations?: boolean }>('/session/me'),
  ]);
  const problem = problemOf(members);
  const signedIn = members.kind !== 'unauthenticated';
  const team = problem === undefined ? await loadTeam(itemsOf(members)) : undefined;

  return (
    <TeamFrame
      t={t}
      language={language}
      signedIn={signedIn}
      known={team !== undefined}
      switchOrganisation={session.kind !== 'ok' || session.value.severalOrganisations !== false}
      name={profile.kind === 'ok' ? named(profile.value.employment?.name, language) : undefined}
      {...(team === undefined ? {} : barTools(team, t, language))}
    >
      {team === undefined ? (
        <div className="mx-auto w-full max-w-2xl">
          <AccessState
            problem={problem ?? 'unavailable'}
            t={t}
            signInUrl={signInUrl()}
            returnTo={`${BASE_PATH}/?lang=${language}`}
          />
        </div>
      ) : (
        <Team team={team} language={language} parameters={parameters} />
      )}
      {signedIn ? <KeepAlive /> : null}
    </TeamFrame>
  );
};

/** Keeps the session alive, from when Identity last renewed it, before its idle limit. */
const KeepAlive = async (): Promise<ReactNode> => {
  const token = (await cookies()).get(PLATFORM_SESSION_COOKIE)?.value;
  const renewedAt = token === undefined ? undefined : accessTokenIssuedAt(token);

  return <SessionKeepAlive {...(renewedAt === undefined ? {} : { renewedAt })} />;
};

/** The top bar's search (the team's people and the reader's pages) and the bell. */
const barTools = (
  team: TeamData,
  t: Translate,
  language: Language,
): { readonly search: ReactNode; readonly bell: ReactNode } => ({
  search: (
    <SearchBox
      entries={[
        ...team.members.map((member) => ({
          label: named(member.name, language) ?? t('team.unknownPerson'),
          href: `${BASE_PATH}/?lang=${language}&member=${encodeURIComponent(member.employmentId)}`,
          ...(member.employmentNumber === undefined ? {} : { hint: member.employmentNumber }),
        })),
        ...menuSearchEntries(t, language),
      ]}
      label={t('ui.search.label')}
      placeholder={t('ui.search.placeholder')}
      noResults={t('ui.search.noResults')}
    />
  ),
  bell: (
    <WaitingBell
      items={waitingItems({ ...team, t, language })}
      t={t}
      pageHref={`${BASE_PATH}/?lang=${language}&waiting=all`}
    />
  ),
});

interface TeamData {
  readonly members: readonly EmploymentSummary[];
  readonly types: readonly LeaveTypeView[];
  readonly requests: readonly LeaveRequestView[];
  readonly claims: readonly ClaimView[];
}

/** The team's reads, once for the page and the bell, so both show the same list. */
const loadTeam = async (members: readonly EmploymentSummary[]): Promise<TeamData> => {
  const [types, requests, claims] = await Promise.all([
    apiGet<Paged<LeaveTypeView>>('/my-team/leave/types'),
    apiGet<Paged<LeaveRequestView>>('/my-team/leave/requests'),
    apiGet<readonly ClaimView[]>('/my-team/leave/claims'),
  ]);

  return {
    members,
    types: itemsOf(types),
    requests: itemsOf(requests),
    claims: claims.kind === 'ok' ? claims.value : [],
  };
};

/** The person picked in the address bar, when they are one of the team; otherwise everybody. */
const memberOf = (
  members: readonly EmploymentSummary[],
  requested: string | undefined,
): EmploymentSummary | undefined => members.find((member) => member.employmentId === requested);

/** The picked person's employee number, or how many people the team has. */
const MemberNumber = ({
  members,
  member,
  t,
}: {
  readonly members: readonly EmploymentSummary[];
  readonly member: EmploymentSummary | undefined;
  readonly t: Translate;
}): ReactNode => (
  <div className="flex items-center gap-3">
    <span
      aria-hidden="true"
      className="me-tile-icon me-tone-lavender inline-flex size-11 shrink-0 items-center justify-center rounded-xl"
    >
      <Icon name="idCard" />
    </span>
    <div className="flex min-w-0 flex-col text-sm">
      <span className="text-muted-foreground">
        {member === undefined ? t('ui.team.peopleTitle') : t('ui.team.employeeNumber')}
      </span>
      <span className="truncate text-base font-semibold" dir="ltr">
        {member === undefined
          ? t('ui.team.peopleCount', { count: `${members.length}` })
          : (member.employmentNumber ?? '—')}
      </span>
    </div>
  </div>
);

const MemberPicker = ({
  members,
  member,
  t,
  language,
}: {
  readonly members: readonly EmploymentSummary[];
  readonly member: EmploymentSummary | undefined;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode =>
  members.length === 0 ? (
    <Panel icon="users" title={t('team.members')}>
      <Empty icon="users">{t('team.noMembers')}</Empty>
    </Panel>
  ) : (
    <div className="me-panel grid gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] lg:items-center">
      <form method="get" action={`${BASE_PATH}/`} className="flex items-end gap-3">
        <span
          aria-hidden="true"
          className="me-tile-icon me-tone-rose inline-flex size-11 shrink-0 items-center justify-center rounded-xl"
        >
          <Icon name="users" />
        </span>
        <input type="hidden" name="lang" value={language} />
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          <span className="text-muted-foreground">{t('ui.team.member')}</span>
          <select
            name="member"
            defaultValue={member?.employmentId ?? ''}
            className="h-10 rounded-xl border border-border bg-card px-3 font-semibold"
          >
            <option value="">{t('ui.team.everybody', { count: `${members.length}` })}</option>
            {members.map((one) => (
              <option key={one.employmentId} value={one.employmentId}>
                {named(one.name, language) ?? t('team.unknownPerson')}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="me-button me-button-primary h-10">
          {t('ui.team.show')}
        </button>
      </form>
      <MemberNumber members={members} member={member} t={t} />
      <a href={`/me/requests?lang=${language}`} className="me-button me-button-outline h-10">
        <Icon name="externalLink" size={18} />
        {t('team.employeePortal')}
      </a>
    </div>
  );

/** Only the picked person's items, or everybody's when nobody is picked. */
const ofMember = <TItem extends { readonly employmentId: string }>(
  items: readonly TItem[],
  member: EmploymentSummary | undefined,
): readonly TItem[] =>
  member === undefined ? items : items.filter((item) => item.employmentId === member.employmentId);

/** The home page with the whole waiting list, or back to the first few, for the same person. */
const waitingToggleHref = (
  language: Language,
  member: EmploymentSummary | undefined,
  allWaiting: boolean,
): string =>
  `${BASE_PATH}/?${new URLSearchParams({
    lang: language,
    ...(member === undefined ? {} : { member: member.employmentId }),
    ...(allWaiting ? {} : { waiting: 'all' }),
  }).toString()}#waiting`;

const Team = ({
  team,
  language,
  parameters,
}: {
  readonly team: TeamData;
  readonly language: Language;
  readonly parameters: Record<string, string | string[] | undefined>;
}): ReactNode => {
  const t = translator(language);
  const { members } = team;
  const member = memberOf(members, single(parameters['member']));
  const requests = ofMember(team.requests, member);
  const claims = ofMember(team.claims, member);
  const waitingLeave = requests.filter(isManagersLeave);
  const waitingClaims = claims.filter(isManagersClaim);
  const lookups = { members, types: team.types, t, language };
  const showPerson = member === undefined;
  const allWaiting = single(parameters['waiting']) === 'all';

  return (
    <>
      <PageBanner icon="users" title={t('team.heading')} lead={t('ui.team.lead')} />
      <Notice notice={single(parameters['notice'])} reason={single(parameters['reason'])} t={t} />
      <MemberPicker members={members} member={member} t={t} language={language} />
      <WaitingPanel
        leave={waitingLeave}
        claims={waitingClaims}
        oneMember={member !== undefined}
        lookups={lookups}
        all={allWaiting}
        toggleHref={waitingToggleHref(language, member, allWaiting)}
      />
      <Panel icon="layers" title={t('claims.heading')}>
        <p className="-mt-2 text-sm text-muted-foreground">
          {member === undefined ? t('ui.team.claimsLeadTeam') : t('ui.team.claimsLead')}
        </p>
        <TeamClaims
          claims={claims.filter((claim) => !isManagersClaim(claim)).slice(0, OTHER_CLAIMS_SHOWN)}
          members={members}
          showPerson={showPerson}
          empty={<Empty icon="wallet">{t('claims.none')}</Empty>}
          t={t}
          language={language}
        />
      </Panel>
      <Panel icon="calendar" title={t('ui.team.leaveTitle')}>
        <TeamRequests
          requests={requests
            .filter((request) => !isManagersLeave(request))
            .slice(0, OTHER_LEAVE_SHOWN)}
          decidable={false}
          showPerson={showPerson}
          empty={<Empty icon="calendar">{t('team.noDecided')}</Empty>}
          lookups={lookups}
        />
      </Panel>
    </>
  );
};

export default HomePage;
