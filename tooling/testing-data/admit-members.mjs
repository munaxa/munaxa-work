/**
 * `--admit-member <sub>` for load-synthetic.mjs: admits existing Identity accounts to the loader's
 * Work tenant through `POST /api/v1/identity/members`. `bootstrap-tenant` binds an organisation to
 * one Work tenant only (ADR-0080), so this is how a second person joins the demo tenant. It admits
 * membership only; grants still come from the person's Identity role.
 */

import { ConfigurationError } from './credentials.mjs';
import { ApiError } from './work-client.mjs';

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A refusal that means the account is already an active or suspended member of this tenant. */
const ALREADY_MEMBER = /membership_not_rejoinable/;

/** The `--admit-member` value, lower-cased; anything but an account sub (a UUID) is refused. */
export const memberSub = (value) => {
  const sub = String(value ?? '').toLowerCase();
  if (!UUID_SHAPE.test(sub))
    throw new ConfigurationError('--admit-member needs an Identity account sub (a UUID).');
  return sub;
};

/**
 * Admits each sub once. A member already admitted counts as present; any other failure throws, so
 * the run stops before any data is written. A dry run writes nothing: members are not listed by
 * account, so it cannot tell whether one is present.
 */
export const admitMembers = async (api, subs, { dryRun, counts, write }) => {
  for (const sub of subs) {
    const label = `membership of account ${sub}`;
    if (dryRun) {
      counts.unverifiable += 1;
      write(`would admit ${label} (or find it present)`);
      continue;
    }
    try {
      await api.post('/api/v1/identity/members', { platformUserId: sub });
      counts.created += 1;
      write(`admitted ${label}`);
    } catch (error) {
      const present =
        error instanceof ApiError &&
        (error.status === 409 || error.status === 422) &&
        ALREADY_MEMBER.test(error.detail ?? '');
      if (!present) throw error;
      counts.existing += 1;
      write(`${label} already present`);
    }
  }
};
