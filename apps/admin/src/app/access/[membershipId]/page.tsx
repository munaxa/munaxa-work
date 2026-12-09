import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Page, PageHeader, Stack } from '@munaxa/ui';

import { loadMemberAccess, notSetUp, type MemberAccess } from '../../../access/api';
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
 * One member's Munaxa Work roles, with Give and Take away for each role Identity offers.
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
        <PageHeader title={title} description={identifier ?? t('admin.roles.memberLead')} />
        <FlashBanner flash={context.flash} language={language} />
        <SignInSection
          t={t}
          signIn={access.signIn}
          membershipId={membershipId}
          back={context.back}
          canManage={holds(context.profile, LOGIN_PERMISSION)}
          canReset={holds(context.profile, RESET_PERMISSION)}
          self={self}
        />
        <JobLinkSection
          t={t}
          language={language}
          membershipId={membershipId}
          back={context.back}
          {...jobLink}
        />
        <MemberRolesBody t={t} language={language} back={context.back} access={access} />
      </Page>
    </div>
  );
};

const MemberRolesBody = ({
  t,
  language,
  back,
  access,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly access: MemberAccess;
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
        back={back}
      />
    </Stack>
  );
};

export default MemberRolesPage;
