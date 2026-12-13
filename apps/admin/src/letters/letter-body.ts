const PLACEHOLDER = /\{\{\s*([^{}]+?)\s*\}\}/gu;

/**
 * An issued letter's text as it was issued: the letter type's text with every `{{ name }}` replaced
 * by the value frozen at issue (owner, 13 Dec 2026: open the letter from Letters and the employee's
 * profile). A value the reader may not see (pay, ADR-0088) stays a dash, never re-read.
 */
export const filledBody = (
  body: string,
  values: Readonly<Record<string, string>> | undefined,
): string => body.replace(PLACEHOLDER, (_whole, name: string) => values?.[name.trim()] ?? '—');
