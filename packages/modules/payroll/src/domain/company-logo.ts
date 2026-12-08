import { accept, refuse, type PayrollResult } from './payroll-rejection.js';

/**
 * The company logo printed on payslips (owner, 8 Dec 2026).
 *
 * **Only an image that is what it says.** PNG or JPEG, recognised by its first bytes as well as by
 * the declared type, so a page or a script renamed `.png` is refused; SVG is not accepted, because
 * an SVG can carry script. At most 512 KB: a logo, not a photograph. A logo is the company's own
 * published mark, not personal data, so its metadata is kept as uploaded.
 */

export const LOGO_MAX_BYTES = 512 * 1024;

export const LOGO_MEDIA_TYPES = ['image/jpeg', 'image/png'] as const;
export type LogoMediaType = (typeof LOGO_MEDIA_TYPES)[number];

const SIGNATURES: Readonly<Record<LogoMediaType, readonly number[]>> = {
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
};

export interface CheckedLogo {
  readonly mediaType: LogoMediaType;
  readonly content: Uint8Array;
}

const isLogoType = (value: string): value is LogoMediaType =>
  (LOGO_MEDIA_TYPES as readonly string[]).includes(value);

export const checkedLogo = (
  declaredType: string,
  content: Uint8Array,
): PayrollResult<CheckedLogo> => {
  const mediaType = declaredType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!isLogoType(mediaType)) return refuse('logo_type_not_allowed', { mediaType });
  if (content.byteLength === 0) return refuse('logo_empty');
  if (content.byteLength > LOGO_MAX_BYTES) {
    return refuse('logo_too_large', { maxBytes: String(LOGO_MAX_BYTES) });
  }
  const signature = SIGNATURES[mediaType];
  if (!signature.every((byte, index) => content[index] === byte)) {
    return refuse('logo_content_mismatch', { mediaType });
  }
  return accept({ mediaType, content });
};
