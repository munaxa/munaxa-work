import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Page, Stack } from '@munaxa/ui';

import { loadMemberAccess, notSetUp, type MemberAccess } from '../../../access/api';
import { MemberCard } from '../../../access/member-card';
import {
  NAME_PERMISSION,
  OutsidePanel,
  REMOVE_PERMISSION,
  isOutside,
} from '../../../access/outside-panel';
import { NotSetUp, RolesSection, memberName } from '../../../access/sections';
import { JobLinkSection, jobLinkProps, mayLink } from '../../../access/job-link';
import { SignInSection } from '../../../access/login-sections';
import { LOGIN_PERMISSION, RESET_PERMISSION } from '../../../access/sign-ins';
import { holds } from '../../../shell/session-profile';
import { AccessState } from '../../../shell/access-state';
import { FlashBanner } from '../../../shell/form-kit';
import { directionOf, type Language, type Translate } from '../../../shell/locale';
import { pageContext, type SearchParameters } from '../../../shell/page-context';

/**
 * One member's Munaxa Work roles, with an on/off switch for each role Identity offers, beside their
 * card, sign-in and job (owner pick 16 Dec 2026, design A "switch list").
 *
 * No `loading.tsx` here or above: this page saves, and Next 15.5 drops the redirect back to a page
 * under a loading boundary (`shell/loading-boundaries.test.ts`).
 */

export const metadata: Metadata = { title: 'Member roles' };

interface PageProps {
  readonly params: Promise<{ readonly membershipId: string }>;
  readonly searchParams: Promise<SearchParameters>;
}

/**
 * What the member signs in with, under their name: the address, or the employee number for a login
 * with no address. Never Identity's placeholder `employee:<account id>` (owner test, 9 Dec 2026),
 * which is an internal identifier and means nothing to HR.
 */
const signInLine = (t: Translate, access: MemberAccess): string | undefined => {
  const email = access.signIn?.email ?? undefined;
  if (email !== undefined) return email;
  const number = access.signIn?.employeeNumber ?? undefined;
  if (number !== undefined) return `${t('admin.login.employeeNumberLine')} ${number}`;
  const held = access.held.kind === 'ok' ? access.held.value.identifier : undefined;
  return held === undefined || held.toLowerCase().startsWith('employee:') ? undefined : held;
};

/** The outside person's panel; the pop-up names them by sign-in when they have no name yet. */
const outsideOf = (
  context: Awaited<ReturnType<typeof pageContext>>,
  access: MemberAccess,
  membershipId: string,
  self: boolean,
  shownAs: { readonly title: string; readonly identifier: string | undefined },
): ReactNode => (
  <OutsidePanel
    t={context.t}
    language={context.language}
    access={access}
    membershipId={membershipId}
    title={
      access.member?.displayName === undefined
        ? (shownAs.identifier ?? shownAs.title)
        : shownAs.title
    }
    back={context.back}
    self={self}
    canName={holds(context.profile, NAME_PERMISSION)}
    canRemove={holds(context.profile, REMOVE_PERMISSION)}
  />
);

/** The side column: the person's card, then how they sign in and the job they are linked to. */
const MemberSide = ({
  t,
  language,
  title,
  identifier,
  access,
  membershipId,
  back,
  canManage,
  canReset,
  outside,
  self,
  jobLink,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly title: string;
  readonly identifier: string | undefined;
  readonly access: MemberAccess;
  readonly membershipId: string;
  readonly back: string;
  readonly canManage: boolean;
  readonly canReset: boolean;
  /** An outside person's name and Remove (owner, 16 Dec 2026), or nothing. */
  readonly outside: ReactNode;
  readonly self: boolean;
  readonly jobLink: Awaited<ReturnType<typeof jobLinkProps>>;
}): ReactNode => (
  <aside className="flex flex-col gap-4">
    <MemberCard
      t={t}
      language={language}
      title={title}
      identifier={identifier}
      member={access.member}
    />
    {outside}
    <div className="work-panel flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <SignInSection
        t={t}
        signIn={access.signIn}
        membershipId={membershipId}
        back={back}
        canManage={canManage}
        canReset={canReset}
        self={self}
      />
      <JobLinkSection
        t={t}
        language={language}
        membershipId={membershipId}
        back={back}
        {...jobLink}
      />
    </div>
  </aside>
);

const MemberRolesPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { membershipId } = await params;
  const context = await pageContext(`/access/${encodeURIComponent(membershipId)}`, searchParams);
  const { language, t } = context;
  const access = await loadMemberAccess(membershipId);
  const self = context.profile?.membershipId === membershipId;
  const jobLink = await jobLinkProps(access, language, !self && mayLink(context.profile));
  const title =
    access.member === undefined
      ? t('admin.roles.memberTitle')
      : access.member.displayName === undefined &&
          (access.member.signIn?.displayName ?? undefined) === undefined &&
          isOutside(access)
        ? t('admin.roles.outside.noName')
        : memberName(t, language, access.member);
  const identifier = signInLine(t, access);

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page>
        <p className="text-sm">
          <a className="underline underline-offset-4" href={`/access?lang=${language}`}>
            {t('admin.roles.back')}
          </a>
        </p>
        <FlashBanner flash={context.flash} language={language} />
        <div className="grid items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <MemberSide
            t={t}
            language={language}
            title={title}
            identifier={identifier}
            access={access}
            membershipId={membershipId}
            back={context.back}
            canManage={holds(context.profile, LOGIN_PERMISSION)}
            canReset={holds(context.profile, RESET_PERMISSION)}
            outside={outsideOf(context, access, membershipId, self, { title, identifier })}
            self={self}
            jobLink={jobLink}
          />
          <MemberRolesBody
            t={t}
            language={language}
            back={context.back}
            access={access}
            memberLabel={title}
          />
        </div>
      </Page>
    </div>
  );
};

const MemberRolesBody = ({
  t,
  language,
  back,
  access,
  memberLabel,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly access: MemberAccess;
  readonly memberLabel: string;
}): ReactNode => {
  if (notSetUp(access.catalogue) || notSetUp(access.held)) return <NotSetUp t={t} />;
  if (access.catalogue.kind !== 'ok') {
    return (
      <AccessState
        state={access.catalogue.kind}
        language={language}
        screen={t('admin.nav.access')}
      />
    );
  }
  if (access.held.kind !== 'ok') {
    return (
      <AccessState state={access.held.kind} language={language} screen={t('admin.nav.access')} />
    );
  }
  return (
    <Stack gap={6}>
      <RolesSection
        t={t}
        language={language}
        catalogue={access.catalogue.value.roles}
        held={access.held.value.roles}
        membershipId={access.held.value.membershipId}
        memberLabel={memberLabel}
        back={back}
      />
    </Stack>
  );
};

export default MemberRolesPage;
