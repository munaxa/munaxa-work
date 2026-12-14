import { isRecord } from './work-roles.client.js';

/**
 * The organisation's password rule as Identity answers it (Identity ADR-0018, Work ADR-0102): who
 * signs in with a passkey only, and how many people have one.
 */
export const PASSWORD_RULES = ['everyone', 'admins-and-hr', 'passkey-holders'] as const;
export type PasswordRule = (typeof PASSWORD_RULES)[number];

export interface SignInRule {
  readonly passkeysAvailable: boolean;
  readonly passwordRule: PasswordRule;
  readonly stats: {
    readonly people: number;
    readonly peopleWithPasskey: number;
    readonly adminsAndHr: number;
    readonly adminsAndHrWithPasskey: number;
  };
}

const count = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;

export const signInRuleFrom = (body: unknown): SignInRule | undefined => {
  if (!isRecord(body) || typeof body.passkeysAvailable !== 'boolean') return undefined;
  const rule = body.passwordRule;
  if (!PASSWORD_RULES.includes(rule as PasswordRule) || !isRecord(body.stats)) return undefined;
  const people = count(body.stats.people);
  const peopleWithPasskey = count(body.stats.peopleWithPasskey);
  const adminsAndHr = count(body.stats.adminsAndHr);
  const adminsAndHrWithPasskey = count(body.stats.adminsAndHrWithPasskey);
  if (
    people === undefined ||
    peopleWithPasskey === undefined ||
    adminsAndHr === undefined ||
    adminsAndHrWithPasskey === undefined
  ) {
    return undefined;
  }
  return {
    passkeysAvailable: body.passkeysAvailable,
    passwordRule: rule as PasswordRule,
    stats: { people, peopleWithPasskey, adminsAndHr, adminsAndHrWithPasskey },
  };
};
