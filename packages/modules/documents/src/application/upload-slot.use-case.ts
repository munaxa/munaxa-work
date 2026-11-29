import { success, type Command, type CommandHandler } from '@work/kernel';

import { refusedBy } from './documents-context.js';
import { DocumentsPermissions } from './documents-permissions.js';
import type { DocumentsDependencies } from './documents-dependencies.js';

/**
 * Asking where to upload one file (H-6).
 *
 * The answer is a one-time slot from the storage adapter: a key it minted inside this tenant, and a
 * short-lived form upload fixed to that key, the declared media type and a size range. The bytes go
 * from the browser to the object store; this module still never sees them.
 *
 * **`document.manage`**, the permission behind creating a document and adding a version, because a
 * slot is only useful for doing exactly that. A slot is not a document and writes no row: until a
 * version names its key, the object is an orphan the bucket's lifecycle rule expires.
 *
 * Without storage the answer is `available: false` and nothing else. No placeholder URL.
 */

export interface RequestUploadSlotCommand extends Command {
  readonly commandName: 'documents.request-upload-slot';
  readonly declaredMediaType: string;
}

export type UploadSlotAnswer =
  | { readonly available: false }
  | {
      readonly available: true;
      readonly storageReference: string;
      readonly url: string;
      readonly fields: Readonly<Record<string, string>>;
      readonly expiresInSeconds: number;
      readonly maxBytes: number;
    };

const MEDIA_TYPE = /^[a-z]+\/[A-Za-z0-9!#$&^_.+-]{1,120}$/;

export const requestUploadSlotHandler = (
  dependencies: DocumentsDependencies,
): CommandHandler<RequestUploadSlotCommand, UploadSlotAnswer> => ({
  commandName: 'documents.request-upload-slot',
  permission: DocumentsPermissions.manage,

  handle: async (command) => {
    if (!MEDIA_TYPE.test(command.declaredMediaType)) {
      return refusedBy<UploadSlotAnswer>({
        reason: 'media_type_malformed',
        messageKey: 'documents.rejection.media_type_malformed',
        detail: { field: 'declaredMediaType' },
      });
    }
    if (!dependencies.storage.available) return success({ available: false });

    const slot = await dependencies.storage.uploadSlot({
      declaredMediaType: command.declaredMediaType,
    });

    return success(slot === undefined ? { available: false } : { available: true, ...slot });
  },
});
