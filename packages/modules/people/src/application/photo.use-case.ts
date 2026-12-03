import { createHash } from 'node:crypto';

import {
  success,
  uuidV7,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
} from '@work/kernel';

import { checkedPhoto, photoIdOf, photoReference } from '../domain/person-photo.js';
import type { PhotoMediaType } from '../domain/person-photo.js';

import { currentTenant, notFound, originOfCurrentRequest, refusedBy } from './people-context.js';
import { PeoplePermissions } from './people-permissions.js';
import { loadPerson, loadWritablePerson, personFrom } from './person-guard.js';
import type { PeopleDependencies } from './people-dependencies.js';

/**
 * A person's profile picture, kept by People (owner request 3 Dec 2026).
 *
 * Uploading needs what changing a person needs (`people.person.manage`); seeing the picture needs
 * what seeing the person needs (`people.person.read`). The picture replaces the person's photograph
 * reference in the same transaction, so the person record and the stored picture never disagree.
 */

export interface UploadPersonPhoto extends Command {
  readonly commandName: 'people.upload-person-photo';
  readonly personId: string;
  readonly mediaType: string;
  readonly content: Uint8Array;
}

export interface PersonPhotoUploaded {
  readonly personId: string;
  readonly photoDocumentId: string;
}

export const uploadPersonPhotoHandler = (
  dependencies: PeopleDependencies,
): CommandHandler<UploadPersonPhoto, PersonPhotoUploaded> => ({
  commandName: 'people.upload-person-photo',
  permission: PeoplePermissions.personManage,

  handle: async (command) => {
    const photo = checkedPhoto(command.mediaType, command.content);
    if (!photo.ok) return refusedBy(photo.error);

    return dependencies.unitOfWork.execute(async (transaction) => {
      const loaded = await loadWritablePerson(transaction, dependencies.stores, command.personId);
      if (!loaded.ok) return loaded;

      const id = uuidV7();
      const reference = photoReference(id);
      const person = personFrom(loaded.value);
      const attached = person.setPhoto(
        reference,
        originOfCurrentRequest(),
        dependencies.clock.now(),
      );
      if (!attached.ok) return refusedBy(attached.error);

      await dependencies.stores.photos.replace(
        transaction,
        {
          id,
          tenantId: currentTenant(),
          personId: person.id,
          mediaType: photo.value.mediaType,
          sizeBytes: photo.value.content.byteLength,
          sha256: createHash('sha256').update(photo.value.content).digest('hex'),
        },
        photo.value.content,
      );
      await dependencies.stores.people.update(transaction, person.snapshot(), loaded.value.version);
      transaction.collect(person.pullEvents());
      return success({ personId: person.id, photoDocumentId: reference });
    });
  },
});

export interface ReadPersonPhoto extends Query {
  readonly queryName: 'people.read-person-photo';
  readonly personId: string;
}

export interface PersonPhotoFile {
  readonly mediaType: PhotoMediaType;
  readonly content: Uint8Array;
}

/** The person's current picture, when People holds one. Absent and refused read the same: 404. */
export const readPersonPhotoHandler = (
  dependencies: PeopleDependencies,
): QueryHandler<ReadPersonPhoto, PersonPhotoFile> => ({
  queryName: 'people.read-person-photo',
  permission: PeoplePermissions.personRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const loaded = await loadPerson(transaction, dependencies.stores, query.personId);
      if (!loaded.ok) return loaded;

      const photoId = photoIdOf(loaded.value.photoDocumentId);
      if (photoId === undefined) return notFound('photo');

      const file = await dependencies.stores.photos.content(transaction, query.personId, photoId);
      return file === undefined ? notFound('photo') : success(file);
    }),
});
