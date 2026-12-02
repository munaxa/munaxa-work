import { ForbiddenException } from '@nestjs/common';
import { unwrapOrThrow, type IdentityDispatcher } from '@work/identity';
import type { PermissionChecker } from '@work/kernel';

import { MANAGE } from './work-role-calls.js';

/**
 * Security review of walkthrough F5, H-1: somebody who gives employee logins without administering
 * members (the HR officer) may invite only an address already on the person's HR record. Otherwise
 * they could put their own address on a job that has no login yet, choose its password and read
 * that person's payslips and records as them. Every change to the HR record is audited, so the
 * address a login goes to is one somebody recorded for that person, not one typed in this form.
 */

const notOnRecord = (): ForbiddenException =>
  new ForbiddenException({
    message:
      "This address is not on the person's record. Add it to their contact details first, or ask an administrator.",
    code: 'work.login_email_not_on_record',
  });

interface ContactLike {
  readonly channel?: unknown;
  readonly value?: unknown;
  readonly effectiveTo?: unknown;
}

/** Whether a contact is an email address in force today. */
const currentEmail = (contact: ContactLike, today: string): string | undefined => {
  if (contact.channel !== 'email' || typeof contact.value !== 'string') return undefined;
  if (typeof contact.effectiveTo === 'string' && contact.effectiveTo.slice(0, 10) < today)
    return undefined;
  return contact.value.trim().toLowerCase();
};

/**
 * Unless the caller administers members, refuses an `email` that is not a current email contact of
 * the person who holds `employmentId`. A login with no address is not this rule's (see ADR-0083).
 */
export const requireEmailOnRecord = async (
  dispatcher: IdentityDispatcher,
  checker: PermissionChecker,
  { employmentId, email }: { readonly employmentId: string; readonly email?: string | undefined },
): Promise<void> => {
  if (email === undefined || (await checker.holds(MANAGE))) return;
  const found = unwrapOrThrow(
    await dispatcher.ask<
      { readonly employment?: { readonly personId?: unknown } },
      { readonly queryName: string; readonly employmentId: string }
    >({ queryName: 'employment.read-employment', employmentId }),
  );
  const personId = found.employment?.personId;
  if (typeof personId !== 'string') throw notOnRecord();
  const profile = await dispatcher.ask<
    { readonly contacts?: readonly ContactLike[] },
    { readonly queryName: string; readonly personId: string }
  >({ queryName: 'people.read-profile', personId });
  if (!profile.ok) throw notOnRecord();
  const today = new Date().toISOString().slice(0, 10);
  const wanted = email.trim().toLowerCase();
  const onRecord = (profile.value.contacts ?? []).some(
    (contact) => currentEmail(contact, today) === wanted,
  );
  if (!onRecord) throw notOnRecord();
};
