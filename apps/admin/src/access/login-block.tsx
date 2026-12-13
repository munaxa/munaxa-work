import type { ReactNode } from 'react';

import { InlineAction } from '../shell/form-kit';
import type { Translate } from '../shell/locale';

import { allowSignIn, endSignIn } from './login-actions';

/**
 * End a leaver's sign-in, or let them back in (owner decision, 13 Dec 2026). The Work app stays
 * signed in until Sign out, so this is how the company ends a person's access: Identity signs them
 * out on every phone and computer at once and refuses their password until they are let back in.
 * Identity decides who may: HR only for employee-only logins, never oneself or an administrator.
 */
export const SignInBlock = ({
  t,
  membershipId,
  back,
  blocked,
}: {
  readonly t: Translate;
  readonly membershipId: string;
  readonly back: string;
  readonly blocked: boolean;
}): ReactNode => (
  <div className="flex flex-col gap-2 border-t border-border pt-3">
    <p className="text-sm font-medium">{t('admin.login.block.title')}</p>
    <p className="text-xs text-muted-foreground">
      {t(blocked ? 'admin.login.block.blocked' : 'admin.login.block.lead')}
    </p>
    <div className="flex flex-wrap gap-2">
      {blocked ? (
        <InlineAction
          action={allowSignIn}
          back={back}
          fields={{ membershipId }}
          label={t('admin.login.block.allow')}
        />
      ) : (
        <InlineAction
          action={endSignIn}
          back={back}
          fields={{ membershipId }}
          label={t('admin.login.block.end')}
          variant="destructive"
        />
      )}
    </div>
  </div>
);

/** Only for a login someone has started using, never one's own, for whoever manages logins. */
export const BlockSection = ({
  t,
  state,
  membershipId,
  back,
  canManage,
  self,
}: {
  readonly t: Translate;
  /** The sign-in's state on the member's page: an unused invitation or setup is not ended here. */
  readonly state: string;
  readonly membershipId: string;
  readonly back: string;
  readonly canManage: boolean;
  readonly self: boolean | undefined;
}): ReactNode =>
  canManage && self !== true && state !== 'pending' && state !== 'setUpPending' ? (
    <SignInBlock t={t} membershipId={membershipId} back={back} blocked={state === 'blocked'} />
  ) : null;
