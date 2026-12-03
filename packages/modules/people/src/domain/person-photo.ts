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
 *
 * **Nothing but the picture is kept** (security review 3 Dec 2026, M-2). A photo taken on a phone
 * carries where and when it was taken, the device, and sometimes the owner's name, in its
 * metadata; everyone who may read the person could read that too. The JPEG metadata segments and
 * the PNG text and `eXIf` chunks are removed before the picture is stored. Only the JPEG
 * orientation is carried over, in a metadata block of its own, so a portrait photo stays upright.
 * A file whose structure cannot be walked is refused rather than stored as it came.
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

/** A JPEG marker that stands alone, with no length after it. */
const standsAlone = (marker: number): boolean =>
  marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);

/** JPEG segments a picture needs to look right: JFIF (APP0), ICC colour (APP2), Adobe (APP14). */
const KEPT_APPLICATION_SEGMENTS = new Set([0xe0, 0xe2, 0xee]);

const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00];

/** The EXIF orientation (1 to 8) in an APP1 segment's body, when it names one. */
const orientationIn = (body: Uint8Array): number | undefined => {
  if (body.byteLength < 14 || !EXIF_HEADER.every((byte, index) => body[index] === byte)) {
    return undefined;
  }
  const tiff = new DataView(body.buffer, body.byteOffset + 6, body.byteLength - 6);
  const little = tiff.getUint16(0) === 0x4949;
  if (!little && tiff.getUint16(0) !== 0x4d4d) return undefined;
  const first = tiff.getUint32(4, little);
  if (first + 2 > tiff.byteLength) return undefined;
  const entries = tiff.getUint16(first, little);
  for (let index = 0; index < entries; index += 1) {
    const at = first + 2 + index * 12;
    if (at + 12 > tiff.byteLength) return undefined;
    if (tiff.getUint16(at, little) === 0x0112 && tiff.getUint16(at + 2, little) === 3) {
      const value = tiff.getUint16(at + 8, little);
      return value >= 1 && value <= 8 ? value : undefined;
    }
  }
  return undefined;
};

/**
 * An APP1 segment holding the orientation and nothing else: `Exif\0\0`, a big-endian TIFF header
 * whose first directory is at offset 8, one entry (Orientation, SHORT, one value), no next one.
 */
const ORIENTATION_HEAD =
  'ffe10022' + '457869660000' + '4d4d002a00000008' + '0001' + '0112000300000001';

const orientationSegment = (orientation: number): Uint8Array =>
  Uint8Array.from([
    ...(ORIENTATION_HEAD.match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16)),
    0x00,
    orientation,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
  ]);

/** The JPEG with its metadata segments removed, or `undefined` when it cannot be walked. */
const jpegWithoutMetadata = (content: Uint8Array): Uint8Array | undefined => {
  const kept: Uint8Array[] = [content.subarray(0, 2)];
  let orientation: number | undefined;
  let at = 2;
  for (;;) {
    if (at >= content.byteLength || content[at] !== 0xff) return undefined;
    while (content[at + 1] === 0xff) at += 1;
    const marker = content[at + 1];
    if (marker === undefined) return undefined;
    if (standsAlone(marker)) {
      kept.push(content.subarray(at, at + 2));
      at += 2;
      continue;
    }
    if (at + 4 > content.byteLength) return undefined;
    const length = ((content[at + 2] ?? 0) << 8) | (content[at + 3] ?? 0);
    const end = at + 2 + length;
    if (length < 2 || end > content.byteLength) return undefined;
    if (marker === 0xda) {
      // Start of scan: the picture itself, to the end of the file. The orientation goes after
      // the JFIF segment when there is one, which readers expect first.
      if (orientation !== undefined) {
        const place = kept[1]?.[1] === 0xe0 ? 2 : 1;
        kept.splice(place, 0, orientationSegment(orientation));
      }
      return concatenated([...kept, content.subarray(at)]);
    }
    const isApplication = marker >= 0xe0 && marker <= 0xef;
    if (marker === 0xe1) orientation ??= orientationIn(content.subarray(at + 4, end));
    if (marker !== 0xfe && (!isApplication || KEPT_APPLICATION_SEGMENTS.has(marker))) {
      kept.push(content.subarray(at, end));
    }
    at = end;
  }
};

/** PNG chunks that carry words or EXIF rather than the picture. */
const DROPPED_PNG_CHUNKS = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);

/** The PNG with its text and EXIF chunks removed, or `undefined` when it cannot be walked. */
const pngWithoutMetadata = (content: Uint8Array): Uint8Array | undefined => {
  const view = new DataView(content.buffer, content.byteOffset, content.byteLength);
  const kept: Uint8Array[] = [content.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= content.byteLength) {
    const length = view.getUint32(at);
    const end = at + 12 + length;
    if (end > content.byteLength) return undefined;
    const type = String.fromCharCode(...content.subarray(at + 4, at + 8));
    if (!DROPPED_PNG_CHUNKS.has(type)) kept.push(content.subarray(at, end));
    at = end;
    if (type === 'IEND') return concatenated(kept);
  }
  return undefined;
};

const concatenated = (parts: readonly Uint8Array[]): Uint8Array => {
  const whole = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.byteLength;
  }
  return whole;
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
  const picture =
    mediaType === 'image/jpeg' ? jpegWithoutMetadata(content) : pngWithoutMetadata(content);
  return picture === undefined
    ? refuse('photo_type_not_allowed')
    : accept({ mediaType, content: picture });
};

/** The reference a person stores for a picture People holds. */
export const photoReference = (photoId: string): string => `${PHOTO_REFERENCE_PREFIX}${photoId}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a reference is in the form only an upload may write (review L-5). */
export const isPhotoReference = (reference: string | undefined): boolean =>
  reference?.startsWith(PHOTO_REFERENCE_PREFIX) === true;

/** The picture a reference names, when it names one People holds; otherwise `undefined`. */
export const photoIdOf = (reference: string | undefined): string | undefined => {
  if (reference === undefined || !isPhotoReference(reference)) return undefined;
  const id = reference.slice(PHOTO_REFERENCE_PREFIX.length);
  return UUID.test(id) ? id : undefined;
};
