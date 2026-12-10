import type { ReactNode } from 'react';

import { InlineAction } from '../shell/form-kit';
import type { Translate } from '../shell/locale';

import { stopEmploymentNumber, useEmploymentNumber } from './login-actions';
import type { MemberSignIn } from './sign-ins';

/**
 * The employment number as a sign-in name, on a job's login (ADR-0083): give it, or (owner pick
 * 10 Dec 2026, "Undo") take it away again. Undo shows only for a login that also has an email,
 * since a login with no email signs in by its number alone. Member administrators only (review of
 * F5, L-3); the API and Identity decide again.
 */
export const NumberActions = ({
  t,
  login,
  back,
}: {
  readonly t: Translate;
  readonly login: MemberSignIn & { readonly employmentId: string };
  readonly back: string;
}): ReactNode => {
  const hasNumber = login.employeeNumber !== undefined && login.employeeNumber !== null;
  if (hasNumber && login.email === null) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <InlineAction
        action={hasNumber ? stopEmploymentNumber : useEmploymentNumber}
        back={back}
        fields={{ employmentId: login.employmentId }}
        label={t(hasNumber ? 'admin.login.stopNumber' : 'admin.login.useNumber')}
        variant="outline"
      />
    </div>
  );
};
