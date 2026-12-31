import { BadRequestException } from '@nestjs/common';

import type { ReadPersonProfiles } from '../application/profiles.query.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** `GET /people/profiles?personIds=a,b`: the ids, each checked, as a `people.read-profiles`. */
export const profilesQuery = (query: Record<string, string | undefined>): ReadPersonProfiles => {
  const asOf = query['asOf'];
  const ids = (query['personIds'] ?? '').split(',').filter((id) => id !== '');
  if (ids.some((id) => !UUID.test(id))) throw new BadRequestException('personIds must be ids');
  return {
    queryName: 'people.read-profiles',
    personIds: ids,
    ...(asOf === undefined ? {} : { asOf: new Date(asOf) }),
  };
};
