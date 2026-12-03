import { accept, refuse, type PeopleResult } from './people-rejection.js';

/**
 * A person's photograph (owner request 3 Dec 2026: "add the user image in his profile").
 *
 * **People keeps the picture itself**, as Leave keeps a sick note (ADR-0086): a deployment may have
 * no document storage, and a profile picture is small and belongs to exactly one person. The
 * person's `photoDocumentId` then holds `people-photo.<id>`, a reference this module resolves.
 *
 * **Only an image that is what it says.** JPEG or PNG, recognised by its first bytes as well as by
 * the declared type, so a page or a script renamed `.png` is refused. At most 1 MB: a profile
 * picture, not a scan.
 */

export const PHOTO_MAX_BYTES = 1024 * 1024;

export const PHOTO_MEDIA_TYPES = ['image/jpeg', 'image/png'] as const;
export type PhotoMediaType = (typeof PHOTO_MEDIA_TYPES)[number];

/** The prefix of the photograph reference a person stores when People holds the picture. */
export const PHOTO_REFERENCE_PREFIX = 'people-photo.';

export interface PersonPhotoState {
  readonly id: string;
  readonly tenantId: string;
  readonly personId: string;
  readonly mediaType: PhotoMediaType;
  readonly sizeBytes: number;
  readonly sha256: string;
}

export interface CheckedPhoto {
  readonly mediaType: PhotoMediaType;
  readonly content: Uint8Array;
}

const SIGNATURES: Readonly<Record<PhotoMediaType, readonly number[]>> = {
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
};

const isPhotoMediaType = (value: string): value is PhotoMediaType =>
  (PHOTO_MEDIA_TYPES as readonly string[]).includes(value);

/** The picture, checked: JPEG or PNG by its bytes as well as its declared type, 1 MB at most. */
export const checkedPhoto = (
  declaredMediaType: string,
  content: Uint8Array,
): PeopleResult<CheckedPhoto> => {
  const mediaType = declaredMediaType.split(';')[0]?.trim().toLowerCase() ?? '';

  if (!isPhotoMediaType(mediaType)) return refuse('photo_type_not_allowed');
  if (content.byteLength === 0) return refuse('photo_type_not_allowed');
  if (content.byteLength > PHOTO_MAX_BYTES) return refuse('photo_too_large');
  if (!SIGNATURES[mediaType].every((byte, index) => content[index] === byte)) {
    return refuse('photo_type_not_allowed');
  }
  return accept({ mediaType, content });
};

/** The reference a person stores for a picture People holds. */
export const photoReference = (photoId: string): string => `${PHOTO_REFERENCE_PREFIX}${photoId}`;

/** The picture a reference names, when it names one People holds; otherwise `undefined`. */
export const photoIdOf = (reference: string | undefined): string | undefined =>
  reference?.startsWith(PHOTO_REFERENCE_PREFIX) === true
    ? reference.slice(PHOTO_REFERENCE_PREFIX.length)
    : undefined;
