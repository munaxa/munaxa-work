import { describe, expect, it } from 'vitest';

import { PHOTO_MAX_BYTES, checkedPhoto, photoIdOf, photoReference } from './person-photo.js';

// prettier-ignore
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 1, 2, 0xff, 0xda, 0x00, 0x02, 3, 4, 0xff, 0xd9]);
// prettier-ignore
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

describe('a person photo', () => {
  it('accepts a JPEG and a PNG that are what they say', () => {
    expect(checkedPhoto('image/jpeg', JPEG).ok).toBe(true);
    expect(checkedPhoto('image/png; charset=binary', PNG).ok).toBe(true);
  });

  it('refuses another type, a renamed file, an empty file and a large one', () => {
    for (const [type, content] of [
      ['application/pdf', JPEG],
      ['image/svg+xml', PNG],
      ['image/png', JPEG],
      ['image/jpeg', new Uint8Array()],
    ] as const) {
      const checked = checkedPhoto(type, content);
      expect(checked.ok ? 'accepted' : checked.error.reason).toBe('photo_type_not_allowed');
    }
    const large = new Uint8Array(PHOTO_MAX_BYTES + 1);
    large.set(JPEG);
    const checked = checkedPhoto('image/jpeg', large);
    expect(checked.ok ? 'accepted' : checked.error.reason).toBe('photo_too_large');
  });

  it('stores a reference the person record accepts, and reads it back', () => {
    const id = '01900000-0000-7000-8000-000000000001';
    const reference = photoReference(id);

    expect(reference).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/);
    expect(photoIdOf(reference)).toBe(id);
    expect(photoIdOf('some-document')).toBeUndefined();
    expect(photoIdOf('people-photo.not-an-id')).toBeUndefined();
    expect(photoIdOf(undefined)).toBeUndefined();
  });

  it('keeps the picture and drops where, when and on what it was taken (review M-2)', () => {
    const secret = [...new TextEncoder().encode('GPS 31.95N 35.91E')];
    // An EXIF block naming orientation 6 (big-endian), then the secret, as a phone writes it.
    // prettier-ignore
    const exifBody = [
      0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1,
      0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0, ...secret,
    ];
    const comment = [...new TextEncoder().encode('owner: Somebody')];
    // prettier-ignore
    const phone = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xe0, 0x00, 0x04, 1, 2,
      0xff, 0xe1, 0x00, exifBody.length + 2, ...exifBody,
      0xff, 0xfe, 0x00, comment.length + 2, ...comment,
      0xff, 0xed, 0x00, 0x04, 9, 9,
      0xff, 0xdb, 0x00, 0x03, 7,
      0xff, 0xda, 0x00, 0x02, 3, 4, 0xff, 0xd9,
    ]);

    const checked = checkedPhoto('image/jpeg', phone);
    expect(checked.ok).toBe(true);
    const kept = checked.ok ? checked.value.content : new Uint8Array();
    const text = new TextDecoder('latin1').decode(kept);
    expect(text).not.toContain('GPS');
    expect(text).not.toContain('owner');
    // The quantisation table and the picture stay, the orientation is carried over.
    expect([...kept.subarray(-7)]).toEqual([0xff, 0xda, 0x00, 0x02, 3, 4, 0xff, 0xd9].slice(1));
    expect(text).toContain('Exif');
    expect([...kept.subarray(0, 8)]).toEqual([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 1, 2]);
    expect(kept[kept.indexOf(0x12) + 8]).toBe(6);

    const plain = checkedPhoto('image/jpeg', JPEG);
    expect(plain.ok && [...plain.value.content]).toEqual([...JPEG]);
  });

  it('drops the text and EXIF chunks of a PNG', () => {
    const words = [...new TextEncoder().encode('Comment\0taken at home')];
    const chunk = [0, 0, 0, words.length, 0x74, 0x45, 0x58, 0x74, ...words, 1, 2, 3, 4];
    const png = new Uint8Array([...PNG.subarray(0, 8), ...chunk, ...PNG.subarray(8)]);

    const checked = checkedPhoto('image/png', png);
    expect(checked.ok && [...checked.value.content]).toEqual([...PNG]);
  });

  it('refuses a file whose structure cannot be walked', () => {
    for (const [type, content] of [
      ['image/jpeg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])],
      ['image/jpeg', new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x40, 0x00, 0, 0])],
      ['image/png', PNG.subarray(0, 9)],
      ['image/png', new Uint8Array([...PNG.subarray(0, 8), 0, 0, 0x10, 0, 0x49, 0x44])],
    ] as const) {
      const checked = checkedPhoto(type, content);
      expect(checked.ok ? 'accepted' : checked.error.reason).toBe('photo_type_not_allowed');
    }
  });
});
