import { success, type Query, type QueryHandler } from '@work/kernel';

import { photoIdOf } from '../domain/person-photo.js';

import { ownPerson } from './my-profile.query.js';
import { notFound } from './people-context.js';
import { PeoplePermissions } from './people-permissions.js';
import type { PeopleDependencies } from './people-dependencies.js';
import type { PersonPhotoFile } from './photo.use-case.js';

/**
 * A person's own photo, for the Work app and the employee website (owner pick 10 Dec 2026: the
 * photo HR adds shows on the person's own phone).
 *
 * **No route here accepts a person.** Whose photo it is comes from the signed-in membership,
 * resolved on the server to its primary job's person, exactly as "My profile" is. Gated by
 * `people.read-own`, which the employee role holds; nobody reads a colleague's photo this way.
 */
export interface ReadMyPhoto extends Query {
  readonly queryName: 'people.my-photo';
}

export const readMyPhotoHandler = (
  dependencies: PeopleDependencies,
): QueryHandler<ReadMyPhoto, PersonPhotoFile> => ({
  queryName: 'people.my-photo',
  permission: PeoplePermissions.readOwn,

  handle: async () => {
    const personId = await ownPerson(dependencies);

    if (personId === undefined) return notFound('photo');

    return dependencies.unitOfWork.execute(async (transaction) => {
      const person = await dependencies.stores.people.byId(transaction, personId);

      if (person === undefined || person.id !== personId) return notFound('photo');

      const photoId = photoIdOf(person.photoDocumentId);

      if (photoId === undefined) return notFound('photo');

      const file = await dependencies.stores.photos.content(transaction, personId, photoId);

      return file === undefined ? notFound('photo') : success(file);
    });
  },
});
