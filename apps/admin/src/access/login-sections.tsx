import type { ReactNode } from 'react';
import { Badge, Section } from '@munaxa/ui';

import {
  CheckboxInput,
  FieldRow,
  FormCard,
  InlineAction,
  SelectInput,
  TextInput,
} from '../shell/form-kit';
import type { EmploymentView } from '@work/employment/contracts';

import { nameIn } from '../employment/locale';
import type { Language, Translate } from '../shell/locale';
import { holds, type SessionProfile } from '../shell/session-profile';

import {
  addLogin,
  giveSetupCode,
  resendInvitation,
  resetTwoStep,
  withdrawInvitation,
} from './login-actions';
import { SignInBlock } from './login-block';
import { NumberActions } from './login-number';
import {
  LOGIN_PERMISSION,
  RESET_PERMISSION,
  type EmploymentLogin,
  type MemberSignIn,
} from './sign-ins';

/**
 * Giving an employee a way to sign in, and looking after an invitation nobody has used yet.
 *
 * The form asks only for an address: Identity sends the person a link in their language to choose
 * their own password, and the login starts with the employee portal alone. Anything more is a role,
 * given on the member's page this form leads to.
 *
 * Every login also signs in with the organisation and the job's employment number (ADR-0083). A
 * person with no email at all gets a login by number only, and their administrator gives them a
 * one-time setup code to choose their own password (owner decision, 2 Dec 2026).
 */

/** Shown on a job that has not ended, to somebody who administers members. */
export const AddLoginCard = ({
  t,
  language,
  employment,
  profile,
  login,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly employment: EmploymentView;
  readonly profile: SessionProfile | undefined;
  readonly login: EmploymentLogin | undefined;
  readonly back: string;
}): ReactNode => {
  if (!holds(profile, LOGIN_PERMISSION)) return null;
  if (login?.hasLogin === true) {
    return (
      <SignsInAs
        t={t}
        language={language}
        login={login}
        back={back}
        canSetNumber={holds(profile, RESET_PERMISSION)}
      />
    );
  }
  if (employment.status === 'ended') return null;
  const personName = nameIn(employment.personName, language);
  return (
    <LoginForm
      t={t}
      language={language}
      employmentId={employment.employmentId}
      personName={personName}
      back={back}
    />
  );
};

/** The job already has its login: who signs in, and where their sign-in and roles are managed. */
const SignsInAs = ({
  t,
  language,
  login,
  back,
  canSetNumber,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly login: MemberSignIn & { readonly employmentId: string };
  readonly back: string;
  /** Giving a login a sign-in number stays with member administrators (review of F5, L-3). */
  readonly canSetNumber: boolean;
}): ReactNode => (
  <Section title={t('admin.login.title')}>
    <p className="flex flex-wrap items-center gap-2 text-sm">
      {t('admin.login.signsInAs')}{' '}
      <bdi dir="ltr" className="font-mono">
        {login.email ?? t('admin.login.noEmail')}
      </bdi>
      <Badge tone={TONE[stateOf(login)]}>{t(`admin.login.state.${stateOf(login)}`)}</Badge>
    </p>
    <NumberLine t={t} signIn={login} />
    {canSetNumber ? <NumberActions t={t} login={login} back={back} /> : null}
    <p className="text-sm">
      <a
        className="underline underline-offset-4"
        href={`/access/${encodeURIComponent(login.membershipId)}?lang=${language}`}
      >
        {t('admin.login.manage')}
      </a>
    </p>
  </Section>
);

const LoginForm = ({
  t,
  language,
  employmentId,
  personName,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly employmentId: string;
  readonly personName: string | undefined;
  readonly back: string;
}): ReactNode => (
  <FormCard
    title={t('admin.login.title')}
    description={t('admin.login.lead')}
    action={addLogin}
    back={back}
    submitLabel={t('admin.login.submit')}
  >
    <input type="hidden" name="employmentId" value={employmentId} />
    <input type="hidden" name="lang" value={language} />
    <FieldRow>
      <TextInput
        name="email"
        type="email"
        label={t('admin.login.email')}
        hint={t('admin.login.emailHint')}
        dir="ltr"
      />
      <TextInput
        name="displayName"
        label={t('admin.login.displayName')}
        hint={t('admin.login.displayNameHint')}
        {...(personName === undefined ? {} : { defaultValue: personName })}
      />
    </FieldRow>
    <SelectInput
      name="locale"
      label={t('admin.login.locale')}
      choices={[
        { value: 'ar', label: t('admin.login.localeAr') },
        { value: 'en', label: t('admin.login.localeEn') },
      ]}
      defaultValue={language}
      required
    />
    <CheckboxInput name="noEmail" label={t('admin.login.noEmailChoice')} />
    <p className="text-xs text-muted-foreground">{t('admin.login.noEmailHint')}</p>
  </FormCard>
);

/** The employment number this person also signs in with, with the organisation (ADR-0083). */
const NumberLine = ({
  t,
  signIn,
}: {
  readonly t: Translate;
  readonly signIn: MemberSignIn;
}): ReactNode =>
  signIn.employeeNumber === undefined || signIn.employeeNumber === null ? null : (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      {t('admin.login.number')}{' '}
      <bdi dir="ltr" className="font-mono">
        {signIn.employeeNumber}
      </bdi>
    </p>
  );

/** A login with no email address: it signs in by organisation and employment number only. */
const withoutEmail = (signIn: MemberSignIn): boolean =>
  signIn.email === null && signIn.employeeNumber !== undefined && signIn.employeeNumber !== null;

const stateOf = (
  signIn: MemberSignIn,
): 'pending' | 'active' | 'unknown' | 'setUpPending' | 'byNumber' | 'blocked' => {
  if (signIn.accountStatus === 'disabled') return 'blocked';
  // No email: no invitation either. Until a setup code is used, nobody knows the password.
  if (withoutEmail(signIn)) return signIn.invitationPending === true ? 'setUpPending' : 'byNumber';
  if (signIn.invitationPending === true) return 'pending';
  if (signIn.emailVerified === true) return 'active';
  return 'unknown';
};

const TONE = {
  pending: 'warning',
  active: 'success',
  unknown: 'muted',
  setUpPending: 'warning',
  byNumber: 'success',
  blocked: 'danger',
} as const;

/** Whether the administrator is offered "Reset two-step" on this sign-in. */
const offersReset = (
  state: ReturnType<typeof stateOf>,
  signIn: MemberSignIn,
  canReset: boolean,
  self: boolean | undefined,
): boolean =>
  state !== 'pending' &&
  state !== 'setUpPending' &&
  canReset &&
  self !== true &&
  signIn.accountStatus !== 'disabled';

/**
 * Whether the caller is offered a setup code: a login with no email, not their own. Whoever gives
 * logins (owner decision of 2 Dec 2026): Identity holds an HR officer to employee logins and emails
 * the organisation's administrators every code an HR officer gives.
 */
const offersSetupCode = (signIn: MemberSignIn, canManage: boolean, self: boolean | undefined) =>
  withoutEmail(signIn) && canManage && self !== true && signIn.accountStatus !== 'disabled';

/** Resend or withdraw an unused invitation; withdraw an unused login with no email. */
const InvitationActions = ({
  t,
  state,
  membershipId,
  back,
}: {
  readonly t: Translate;
  readonly state: ReturnType<typeof stateOf>;
  readonly membershipId: string;
  readonly back: string;
}): ReactNode => {
  if (state === 'setUpPending') {
    // A login with no email that nobody has used yet can still be withdrawn (no email to resend).
    return (
      <div className="flex flex-wrap gap-2">
        <InlineAction
          action={withdrawInvitation}
          back={back}
          fields={{ membershipId }}
          label={t('admin.login.withdrawNumber')}
          variant="destructive"
        />
      </div>
    );
  }
  if (state !== 'pending') return null;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <InlineAction
          action={resendInvitation}
          back={back}
          fields={{ membershipId }}
          label={t('admin.login.resend')}
        />
        <InlineAction
          action={withdrawInvitation}
          back={back}
          fields={{ membershipId }}
          label={t('admin.login.withdraw')}
          variant="destructive"
        />
      </div>
      <p className="text-xs text-muted-foreground">{t('admin.login.withdrawNote')}</p>
    </>
  );
};

/** One member's sign-in: the address, whether it is in use, and what an open invitation allows. */
export const SignInSection = ({
  t,
  signIn,
  membershipId,
  back,
  canManage,
  canReset = false,
  self,
}: {
  readonly t: Translate;
  readonly signIn: MemberSignIn | undefined;
  readonly membershipId: string;
  readonly back: string;
  /** May give, re-send or withdraw a login and give setup codes (`identity.employee-login.manage`). */
  readonly canManage: boolean;
  /** May reset two-step sign-in (`identity.membership.manage`). */
  readonly canReset?: boolean;
  /** The administrator's own sign-in: Identity refuses resetting it, so no button is offered. */
  readonly self?: boolean;
}): ReactNode => {
  if (signIn === undefined) return null;
  const state = stateOf(signIn);
  return (
    <Section title={t('admin.login.signInTitle')} description={t('admin.login.signInLead')}>
      <div className="flex flex-col gap-3">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <bdi dir="ltr" className="font-mono">
            {signIn.email ?? t('admin.login.noEmail')}
          </bdi>
          <Badge tone={TONE[state]}>{t(`admin.login.state.${state}`)}</Badge>
        </p>
        <NumberLine t={t} signIn={signIn} />
        {offersSetupCode(signIn, canManage, self) ? (
          <SetupCode t={t} membershipId={membershipId} back={back} />
        ) : null}
        {canManage ? (
          <InvitationActions t={t} state={state} membershipId={membershipId} back={back} />
        ) : null}
        {offersReset(state, signIn, canReset, self) ? (
          <TwoStepReset t={t} membershipId={membershipId} back={back} />
        ) : null}
        {canManage && self !== true && state !== 'pending' && state !== 'setUpPending' ? (
          <SignInBlock
            t={t}
            membershipId={membershipId}
            back={back}
            blocked={state === 'blocked'}
          />
        ) : null}
      </div>
    </Section>
  );
};

/**
 * For a member with no email (ADR-0083): a one-time code to choose their own password, the first
 * time or after forgetting it. The administrator checks it is really them before handing it over.
 */
const SetupCode = ({
  t,
  membershipId,
  back,
}: {
  readonly t: Translate;
  readonly membershipId: string;
  readonly back: string;
}): ReactNode => (
  <div className="flex flex-col gap-2 border-t border-border pt-3">
    <p className="text-sm font-medium">{t('admin.login.setupCode.title')}</p>
    <p className="text-xs text-muted-foreground">{t('admin.login.setupCode.lead')}</p>
    <p className="text-xs text-muted-foreground">{t('admin.login.setupCode.check')}</p>
    <div className="flex flex-wrap gap-2">
      <InlineAction
        action={giveSetupCode}
        back={back}
        fields={{ membershipId }}
        label={t('admin.login.setupCode.give')}
      />
    </div>
  </div>
);

/**
 * For a member who lost their phone and their recovery codes (owner request, 1 Dec 2026). The
 * administrator checks it is really them first; Identity then signs them out everywhere, emails
 * them, and asks them to set two-step up again at their next sign-in. Another administrator's needs
 * a second administrator to press it too.
 */
const TwoStepReset = ({
  t,
  membershipId,
  back,
}: {
  readonly t: Translate;
  readonly membershipId: string;
  readonly back: string;
}): ReactNode => (
  <div className="flex flex-col gap-2 border-t border-border pt-3">
    <p className="text-sm font-medium">{t('admin.login.twoStep.title')}</p>
    <p className="text-xs text-muted-foreground">{t('admin.login.twoStep.lead')}</p>
    <p className="text-xs text-muted-foreground">{t('admin.login.twoStep.check')}</p>
    <div className="flex flex-wrap gap-2">
      <InlineAction
        action={resetTwoStep}
        back={back}
        fields={{ membershipId }}
        label={t('admin.login.twoStep.reset')}
        variant="destructive"
      />
    </div>
  </div>
);
