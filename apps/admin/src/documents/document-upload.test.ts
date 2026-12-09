import { describe, expect, it } from 'vitest';

import { isAcceptedFile, MAX_BYTES, ownerOf } from './document-upload';

/** HR's document upload: which files are taken and whose document it is (owner, 9 Dec 2026). */
const ID = '0b5e1c2a-7d4f-4a51-9a3e-0e6f5b7c9d11';

describe('a document HR uploads', () => {
  it('takes a PDF, JPEG or PNG of at most 10 MB, and nothing empty', () => {
    expect(isAcceptedFile({ type: 'application/pdf', size: 1_000 })).toBe(true);
    expect(isAcceptedFile({ type: 'image/png', size: MAX_BYTES })).toBe(true);
    expect(isAcceptedFile({ type: 'image/png', size: MAX_BYTES + 1 })).toBe(false);
    expect(isAcceptedFile({ type: 'text/html', size: 10 })).toBe(false);
    expect(isAcceptedFile({ type: 'application/pdf', size: 0 })).toBe(false);
  });

  it('belongs to the company or to one employee, named by an identifier', () => {
    expect(ownerOf(`company:${ID}`)).toEqual({ ownerType: 'legal_entity', ownerId: ID });
    expect(ownerOf(`employee:${ID}`)).toEqual({ ownerType: 'employment', ownerId: ID });
    expect(ownerOf(`person:${ID}`)).toBeUndefined();
    expect(ownerOf('employee:../../x')).toBeUndefined();
    expect(ownerOf('company')).toBeUndefined();
  });
});
