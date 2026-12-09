'use server';

import { createHash } from 'node:crypto';
import type { DocumentView } from '@work/documents/contracts';

import { apiSend } from '../shell/api-write';
import { backOf, bilingual, defined, flag, optionalText, text } from '../shell/form-data';
import { finish, refusalKey, refuse } from '../shell/form-result';
import { codeFrom } from '../letters/letter-text';
import { isAcceptedFile, isStorageAddress, ownerOf } from './document-upload';

/**
 * HR files company and employee documents (owner, 9 Dec 2026).
 *
 * A file goes the way the Documents API asks (H-6): the document is recorded, the API mints a
 * one-time upload slot for this company's storage, this server sends the bytes there, and the
 * version is recorded with the reference the API chose, the size and the SHA-256 of the bytes.
 * Nothing here chooses where a file is stored.
 */

/** A kind of document, such as Commercial registration, Passport copy or Contract. */
export const addDocumentType = async (form: FormData): Promise<void> => {
  const name = bilingual(form, 'name');
  const forCompany = text(form, 'for') === 'company';
  return finish(
    await apiSend('POST', '/documents/types', {
      code: codeFrom(name.en),
      name,
      ownerTypes: forCompany ? ['legal_entity'] : ['employment'],
      expires: flag(form, 'expires'),
      requiresVerification: false,
      confidentiality: flag(form, 'confidential') ? 'confidential' : 'normal',
      employeeVisible: !forCompany && flag(form, 'employeeVisible'),
      managerVisible: false,
    }),
    backOf(form),
    'admin.documents.typeAdded',
  );
};

interface Slot {
  readonly available: boolean;
  readonly url?: string;
  readonly fields?: Readonly<Record<string, string>>;
  readonly storageReference?: string;
  readonly maxBytes?: number;
}

/**
 * The file into this company's storage, through a slot the API minted. The reference on success,
 * or the sentence that says what went wrong.
 */
const storeBytes = async (
  file: File,
): Promise<{ readonly reference: string } | { readonly problem: string }> => {
  const slot = await apiSend<Slot>('POST', '/documents/upload-slots', {
    declaredMediaType: file.type,
  });
  if (slot.kind !== 'ok') return { problem: refusalKey(slot.status, slot.code, slot.detail) };
  if (slot.value?.available !== true || slot.value.storageReference === undefined) {
    return { problem: 'admin.documents.noStorage' };
  }
  if (slot.value.maxBytes !== undefined && file.size > slot.value.maxBytes) {
    return { problem: 'admin.documents.badFile' };
  }
  return (await sendToSlot(slot.value, file))
    ? { reference: slot.value.storageReference }
    : { problem: 'admin.documents.uploadFailed' };
};

/** Sends the bytes to the slot the API minted: its fields, then the file, as S3 expects. */
const sendToSlot = async (slot: Slot, file: File): Promise<boolean> => {
  if (slot.url === undefined || !isStorageAddress(slot.url)) return false;
  const body = new FormData();
  for (const [name, value] of Object.entries(slot.fields ?? {})) body.append(name, value);
  body.append('file', file, file.name);
  try {
    const response = await fetch(slot.url, { method: 'POST', body, cache: 'no-store' });
    return response.ok;
  } catch {
    return false;
  }
};

/**
 * A document with its file, for the company or for one employee. The file is stored first, so a
 * failed upload leaves no document without its file.
 */
export const uploadDocument = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const file = form.get('file');
  if (!(file instanceof File) || !isAcceptedFile(file)) {
    return refuse(back, 'admin.documents.badFile');
  }
  const owner = ownerOf(text(form, 'owner'));
  if (owner === undefined) return refuse(back, 'admin.documents.badOwner');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const stored = await storeBytes(file);
  if ('problem' in stored) return refuse(back, stored.problem);

  const created = await apiSend<DocumentView>(
    'POST',
    '/documents',
    defined({
      documentTypeId: text(form, 'documentTypeId'),
      ...owner,
      title: bilingual(form, 'title'),
      issueDate: optionalText(form, 'issueDate'),
      expiryDate: optionalText(form, 'expiryDate'),
      source: 'direct',
    }),
  );
  if (created.kind !== 'ok' || created.value === undefined) {
    return finish(created, back, 'admin.documents.uploaded');
  }
  return finish(
    await apiSend('POST', `/documents/${encodeURIComponent(created.value.documentId)}/versions`, {
      storageReference: stored.reference,
      originalFileName: file.name.slice(0, 255) || 'document',
      declaredMediaType: file.type,
      sizeInBytes: String(file.size),
      contentHash: createHash('sha256').update(bytes).digest('hex'),
      source: 'direct',
    }),
    back,
    'admin.documents.uploaded',
  );
};
