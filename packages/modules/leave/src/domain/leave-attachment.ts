import { accept, refuse, type LeaveResult } from './leave-rejection.js';

/**
 * A document attached to a leave request (owner ask, 2 Dec 2026: "add a place to attach a document
 * in a leave request"), most often a sick note.
 *
 * **Leave keeps the file itself** (ADR-0086). It is small, it belongs to one request, and the people
 * who may open it are exactly the people who may decide or read that request, so Leave's own rules
 * decide, with no second register to keep in step.
 *
 * **Only what can be opened safely.** PDF, JPEG and PNG, recognised by their first bytes as well as
 * by the type the browser declared, so a page or a script renamed `.pdf` is refused. At most 5 MB.
 * It is always served as a download, never rendered on our origin.
 *
 * **Uploaded first, then claimed.** The file is stored unlinked by the person uploading it; the
 * request they raise next names it, and only that person's request for that same job can claim it,
 * once. A file nobody claims is never shown to anyone.
 */

export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;

export const ATTACHMENT_MEDIA_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export type AttachmentMediaType = (typeof ATTACHMENT_MEDIA_TYPES)[number];

/** The prefix of the reference a request stores for an attachment Leave holds. */
export const ATTACHMENT_REFERENCE_PREFIX = 'leave-attachment:';

export interface LeaveAttachmentState {
  readonly id: string;
  readonly tenantId: string;
  /** The job the file was uploaded for. A request for another job cannot claim it. */
  readonly employmentId: string;
  readonly uploadedBy: string;
  readonly leaveRequestId?: string;
  /** Set instead of `leaveRequestId` when an overtime or expense claim took it (ADR-0087). */
  readonly leaveClaimId?: string;
  readonly fileName: string;
  readonly mediaType: AttachmentMediaType;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly version: number;
}

export interface LeaveAttachmentFile {
  readonly fileName: string;
  readonly mediaType: AttachmentMediaType;
  readonly content: Uint8Array;
}

const SIGNATURES: Readonly<Record<AttachmentMediaType, readonly number[]>> = {
  'application/pdf': [0x25, 0x50, 0x44, 0x46, 0x2d],
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
};

const EXTENSIONS: Readonly<Record<AttachmentMediaType, string>> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

const isAttachmentMediaType = (value: string): value is AttachmentMediaType =>
  (ATTACHMENT_MEDIA_TYPES as readonly string[]).includes(value);

const startsWith = (content: Uint8Array, signature: readonly number[]): boolean =>
  signature.every((byte, index) => content[index] === byte);

/**
 * A name safe to put in a download header and on a screen: letters, digits and a few marks, at
 * most 120 characters, ending in the extension of what the file really is. Never a path.
 */
export const safeFileName = (requested: string, mediaType: AttachmentMediaType): string => {
  const base = requested
    .split(/[\\/]/u)
    .pop()
    ?.replace(/\.[A-Za-z0-9]{1,8}$/u, '')
    .replace(/[^\p{L}\p{N} ._()-]/gu, '')
    .trim()
    .slice(0, 100);

  return `${base === undefined || base === '' ? 'document' : base}.${EXTENSIONS[mediaType]}`;
};

/** The file, checked: a known type, the bytes of that type, not empty and not too large. */
/** At most this many files waiting to be claimed, per person (review M-2). */
export const ATTACHMENT_UNCLAIMED_LIMIT = 10;

/** How many files one request or claim may carry (owner, 8 Dec 2026: "many attachments"). */
export const ATTACHMENTS_PER_REQUEST = 5;

/**
 * The uploads a request or claim names: the older single `attachmentId` and the list, once each,
 * in the order sent. `undefined` when more than the limit were named.
 */
export const namedAttachments = (command: {
  readonly attachmentId?: string;
  readonly attachmentIds?: readonly string[];
}): readonly string[] | undefined => {
  const all = [
    ...(command.attachmentId === undefined ? [] : [command.attachmentId]),
    ...(command.attachmentIds ?? []),
  ];
  const unique = [...new Set(all)];

  return unique.length > ATTACHMENTS_PER_REQUEST ? undefined : unique;
};

/** An unclaimed file is removed this long after it was uploaded (review M-2). */
export const ATTACHMENT_UNCLAIMED_HOURS = 24;

export const checkedAttachment = (
  fileName: string,
  declaredMediaType: string,
  content: Uint8Array,
): LeaveResult<LeaveAttachmentFile> => {
  const mediaType = declaredMediaType.split(';')[0]?.trim().toLowerCase() ?? '';

  if (!isAttachmentMediaType(mediaType)) return refuse('attachment_type_not_allowed');
  if (content.byteLength === 0) return refuse('attachment_empty');
  if (content.byteLength > ATTACHMENT_MAX_BYTES) return refuse('attachment_too_large');
  if (!startsWith(content, SIGNATURES[mediaType])) return refuse('attachment_type_not_allowed');

  return accept({ fileName: safeFileName(fileName, mediaType), mediaType, content });
};
