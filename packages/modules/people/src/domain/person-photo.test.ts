import { describe, expect, it } from 'vitest';

import { PHOTO_MAX_BYTES, checkedPhoto, photoIdOf, photoReference } from './person-photo.js';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);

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
    expect(photoIdOf(undefined)).toBeUndefined();
  });
});
