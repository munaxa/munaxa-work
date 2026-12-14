'use server';

import { apiSend } from '../shell/api-write';
import { backOf, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';

/** The company's rule for passwords once people have a passkey (Identity ADR-0018). */
const RULES = new Set(['everyone', 'admins-and-hr', 'passkey-holders']);

export const saveSignInRule = async (form: FormData): Promise<void> => {
  const passwordRule = text(form, 'passwordRule');
  if (!RULES.has(passwordRule)) return refuse(backOf(form), 'admin.problem.invalid');
  return finish(
    await apiSend('PUT', '/identity/sign-in-rule', { passwordRule }),
    backOf(form),
    'admin.result.signInRule',
  );
};
