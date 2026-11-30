import { describe, expect, it } from 'vitest';

import {
  ADMINISTRATOR,
  VERIFIER,
  attempt,
  harnessFor,
  respondingStorage,
  send,
} from './documents-test-harness.js';
import { ALL_DOCUMENTS_PERMISSIONS, DocumentsPermissions } from './documents-permissions.js';
import type { UploadSlotAnswer } from './upload-slot.use-case.js';

/**
 * H-6: asking where to upload a file. Nothing is written; the storage adapter mints the key.
 */

describe('requesting an upload slot', () => {
  it('answers unavailable, and nothing else, without storage', async () => {
    const harness = harnessFor();
    const answer = await harness.as(ADMINISTRATOR, () =>
      send<UploadSlotAnswer>(harness, {
        commandName: 'documents.request-upload-slot',
        declaredMediaType: 'application/pdf',
      }),
    );

    expect(answer).toEqual({ available: false });
  });

  it('hands back the slot the storage adapter minted', async () => {
    const harness = harnessFor({ storage: respondingStorage() });
    const answer = await harness.as(ADMINISTRATOR, () =>
      send<UploadSlotAnswer>(harness, {
        commandName: 'documents.request-upload-slot',
        declaredMediaType: 'application/pdf',
      }),
    );

    expect(answer).toMatchObject({
      available: true,
      storageReference: 'tenants/double/documents/slot',
      fields: { 'Content-Type': 'application/pdf' },
    });
  });

  it('needs document.manage', async () => {
    const harness = harnessFor({
      storage: respondingStorage(),
      permissions: ALL_DOCUMENTS_PERMISSIONS.filter(
        (permission) => permission !== DocumentsPermissions.manage,
      ),
    });
    const refused = await harness.as(VERIFIER, () =>
      attempt(harness, {
        commandName: 'documents.request-upload-slot',
        declaredMediaType: 'application/pdf',
      }),
    );

    expect(refused.ok).toBe(false);
  });

  it('refuses a media type that is not one', async () => {
    const harness = harnessFor({ storage: respondingStorage() });
    const refused = await harness.as(ADMINISTRATOR, () =>
      attempt(harness, {
        commandName: 'documents.request-upload-slot',
        declaredMediaType: 'pdf',
      }),
    );

    expect(refused.ok).toBe(false);
  });
});
