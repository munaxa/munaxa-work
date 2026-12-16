import { cache } from 'react';
import type { PersonView } from '@work/people/contracts';

import { apiRead } from './api-request';

/**
 * Which people have a profile picture (owner test, 16 Dec 2026: "I can see the employee image in
 * All employees, but it does not reflect to all the website").
 *
 * Read from the People register as the signed-in person, the same read the Employees list makes:
 * People names a picture only to a reader who may read the person, and the picture itself is
 * served by the same rule (`people.person.read`), so this widens nothing. A reader who may not read
 * the register gets an empty map and every screen keeps its initials.
 *
 * One read per hundred people (People's largest page), at most ten, once per request however many
 * screens and tables ask: the pictures themselves load lazily in the browser, and only for people
 * that have one, so a list never asks for a picture that is not there.
 */

const PAGE = 100;
const PAGES = 10;

interface PagedPeople {
  readonly items?: readonly PersonView[];
  readonly total?: number;
}

export const photoReferences = cache(async (): Promise<ReadonlyMap<string, string>> => {
  const found = new Map<string, string>();
  let seen = 0;
  for (let page = 1; page <= PAGES; page += 1) {
    const answer = await apiRead<PagedPeople>(`/people?page=${String(page)}&size=${String(PAGE)}`);
    const items = answer?.items ?? [];
    for (const person of items) {
      if (person.photoDocumentId !== undefined) found.set(person.personId, person.photoDocumentId);
    }
    seen += items.length;
    if (items.length < PAGE || (answer?.total !== undefined && seen >= answer.total)) break;
  }
  return found;
});
