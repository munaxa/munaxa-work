import { Alert, Page, Section } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { cookies } from 'next/headers';

import { apiGet, signInUrl, type ApiOutcome } from '../shell/api';
import { AccessState, type AccessProblem } from '../shell/access-state';
import { BASE_PATH } from '../shell/base-path';
import {
  directionOf,
  isLanguage,
  translator,
  type Language,
  type Translate,
} from '../shell/locale';
import { PortalHeader } from '../shell/portal-header';
import { PLATFORM_SESSION_COOKIE, accessTokenIssuedAt } from '../shell/session';
import { SessionKeepAlive } from '../shell/session-keep-alive';
import { Members } from '../team/members';
import { TeamClaims } from '../team/claims';
import { TeamRequests } from '../team/requests';
import { waitingItems } from '../team/waiting';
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
 * The line manager's home: who reports to them, what is waiting for their decision, and what they
 * decided lately. Every read is a team route that resolves "my team" from the session on the server.
 */
const HomePage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = translator(language);
  const members = await apiGet<Paged<EmploymentSummary>>('/my-team/leave/members');
  const problem = problemOf(members);
  const signedIn = members.kind !== 'unauthenticated';
  const team = problem === undefined ? await loadTeam(itemsOf(members)) : undefined;
  // When Identity last renewed the session, so the keep-alive renews before its idle limit.
  const token = (await cookies()).get(PLATFORM_SESSION_COOKIE)?.value;
  const renewedAt = token === undefined ? undefined : accessTokenIssuedAt(token);

  return (
    <main lang={language} dir={directionOf(language)} className="mx-auto max-w-4xl p-4 sm:p-8">
      <Page gap={6}>
        <PortalHeader
          t={t}
          language={language}
          basePath={BASE_PATH}
          signedIn={signedIn}
          {...(team === undefined ? {} : { waiting: waitingItems({ ...team, t, language }) })}
        />
        {team === undefined ? (
          <AccessState
            problem={problem ?? 'unavailable'}
            t={t}
            signInUrl={signInUrl()}
            returnTo={`${BASE_PATH}/?lang=${language}`}
          />
        ) : (
          <Team team={team} language={language} parameters={parameters} />
        )}
      </Page>
      {signedIn ? <SessionKeepAlive {...(renewedAt === undefined ? {} : { renewedAt })} /> : null}
    </main>
  );
};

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
  const { members, requests: all } = team;
  const lookups = { members, types: team.types, t, language };

  return (
    <>
      <Section
        title={t('team.heading')}
        actions={
          <a className="text-sm underline underline-offset-4" href={`/me/?lang=${language}`}>
            {t('team.employeePortal')}
          </a>
        }
      >
        <Members members={members} t={t} language={language} />
      </Section>
      <Notice notice={single(parameters['notice'])} reason={single(parameters['reason'])} t={t} />
      <Section title={t('team.pending')} description={t('team.privacy')}>
        <TeamRequests
          requests={all.filter((request) => request.state === 'pending_approval')}
          decidable
          empty={t('team.noPending')}
          lookups={lookups}
        />
      </Section>
      <Section title={t('claims.heading')}>
        <TeamClaims claims={team.claims.slice(0, 30)} members={members} t={t} language={language} />
      </Section>
      <Section title={t('team.decided')}>
        <TeamRequests
          requests={all.filter((request) => request.state !== 'pending_approval').slice(0, 20)}
          decidable={false}
          empty={t('team.noDecided')}
          lookups={lookups}
        />
      </Section>
    </>
  );
};

export default HomePage;
