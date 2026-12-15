import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * The connection key the fingerprint connector sends (owner approved the design, 15 Dec 2026).
 *
 *     mxk_<company and key, 43 characters>_<secret, 43 characters>
 *
 * The first part is the company's identifier and the key's own identifier, sixteen bytes each, in
 * base64url. It says *where to look*, never *who may*: the request is put in that company's context
 * and the key is read there under the tenant policy like any row, so a made-up company finds no key.
 * The secret is 32 random bytes; only its SHA-256 digest is stored, and it is compared in constant
 * time. A digest without a salt is enough for 256 random bits: there is nothing to guess.
 */

const PREFIX = 'mxk_';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PART = /^[A-Za-z0-9_-]{43}$/;
/** The longest key accepted from a header: no parsing of anything larger. */
export const MAX_KEY_LENGTH = 100;

export interface ParsedKey {
  readonly tenantId: string;
  readonly keyId: string;
  readonly secret: string;
}

const uuidBytes = (uuid: string): Buffer => Buffer.from(uuid.replace(/-/g, ''), 'hex');

const uuidOf = (bytes: Buffer): string => {
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

/** The SHA-256 digest of a secret, in hex: what the table keeps. */
export const digestOf = (secret: string): string =>
  createHash('sha256').update(secret, 'utf8').digest('hex');

/** A new key for this company and key identifier, and what to store for it. */
export const newKey = (
  tenantId: string,
  keyId: string,
): { readonly key: string; readonly digest: string; readonly hint: string } => {
  if (!UUID.test(tenantId) || !UUID.test(keyId)) throw new Error('Not identifiers.');
  const where = Buffer.concat([uuidBytes(tenantId), uuidBytes(keyId)]).toString('base64url');
  const secret = randomBytes(32).toString('base64url');
  const key = `${PREFIX}${where}_${secret}`;
  return { key, digest: digestOf(secret), hint: key.slice(-4) };
};

/** The parts of a presented key, or undefined for anything that is not one. Never throws. */
export const parseKey = (presented: unknown): ParsedKey | undefined => {
  if (typeof presented !== 'string') return undefined;
  const value = presented.trim();
  if (value.length > MAX_KEY_LENGTH || !value.startsWith(PREFIX)) return undefined;
  const where = value.slice(PREFIX.length, PREFIX.length + 43);
  const secret = value.slice(PREFIX.length + 44);
  if (value.charAt(PREFIX.length + 43) !== '_' || !PART.test(where) || !PART.test(secret)) {
    return undefined;
  }
  const bytes = Buffer.from(where, 'base64url');
  if (bytes.length !== 32) return undefined;
  const tenantId = uuidOf(bytes.subarray(0, 16));
  const keyId = uuidOf(bytes.subarray(16));
  return UUID.test(tenantId) && UUID.test(keyId) ? { tenantId, keyId, secret } : undefined;
};

/** Whether the presented secret is the one whose digest is stored, in constant time. */
export const secretMatches = (secret: string, storedDigest: string): boolean => {
  const presented = Buffer.from(digestOf(secret), 'hex');
  const stored = Buffer.from(storedDigest, 'hex');
  return stored.length === presented.length && timingSafeEqual(presented, stored);
};
