import { rejected, success, type Query, type QueryHandler } from '@work/kernel';

import type { PersonProfileView } from '../contracts/views.js';

import { PeoplePermissions } from './people-permissions.js';
import { MAX_PEOPLE_PER_READ } from './people-queries.js';
import { nameView, personView } from './people-views.js';
import { heldPermissions, sectionsFor } from './profile.query.js';
import type { PeopleDependencies } from './people-dependencies.js';

export interface ReadPersonProfiles extends Query {
  readonly queryName: 'people.read-profiles';
  readonly personIds: readonly string[];
  readonly asOf?: Date;
}

/**
 * Several people's files at once, for a screen that lists dates from many files (admin Home's
 * "Coming up": birthdays, expiring papers).
 *
 * Each file is the one `people.read-profile` answers, assembled by the same rules: a section the
 * caller may not read is absent and named in `withheld`. Home asked for each file in turn, one
 * request per person: 129 requests on every visit for Munaxa Group (owner test 31 Dec 2026,
 * "admin.tamer is slow"). This answers up to {@link MAX_PEOPLE_PER_READ} people in one request
 * and one transaction.
 *
 * **Identifier values are never shown here**, whatever the caller holds. Showing a value is the
 * one read in this module that is recorded (a disclosure), and a list screen has no reason to show
 * a passport number: reading a value stays a deliberate act on one person's file. People not found
 * are left out, never reported as an error.
 */
export const readPersonProfilesHandler = (
  dependencies: PeopleDependencies,
): QueryHandler<ReadPersonProfiles, readonly PersonProfileView[]> => ({
  queryName: 'people.read-profiles',
  permission: PeoplePermissions.personRead,

  handle: async (query) => {
    const ids = [...new Set(query.personIds)];

    if (ids.length > MAX_PEOPLE_PER_READ) {
      return rejected(`at most ${String(MAX_PEOPLE_PER_READ)} people can be read at once`);
    }
    if (ids.length === 0) return success([]);

    const allowed = await heldPermissions(dependencies);
    const held = new Set(
      [...allowed].filter((permission) => permission !== PeoplePermissions.identifierReadValue),
    );

    return dependencies.unitOfWork.execute(async (transaction) => {
      const people = await dependencies.stores.people.byIds(transaction, ids);
      const names = await dependencies.stores.names.forPeople(
        transaction,
        people.map((person) => person.id),
      );
      const asOf = query.asOf ?? dependencies.clock.now();
      const files: PersonProfileView[] = [];

      for (const person of people) {
        const own = names.filter((name) => name.personId === person.id);
        const sections = await sectionsFor(transaction, dependencies, person.id, held);

        files.push({
          person: personView(person, own, asOf, {
            sensitive: held.has(PeoplePermissions.sensitiveRead),
            identifierValues: false,
          }),
          names: own.map(nameView),
          ...sections.included,
          withheld: sections.withheld,
        });
      }
      return success(files);
    });
  },
});
