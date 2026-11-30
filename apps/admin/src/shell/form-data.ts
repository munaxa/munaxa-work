/**
 * Reading a submitted form, field by field, without deciding anything about the domain.
 *
 * Each helper turns what a browser sent into the shape the API's request body names, and nothing
 * more: a blank optional field is *absent* rather than an empty string (the API treats the two
 * differently), and a number that is not a number is absent too, so the API's own validation
 * answers rather than this file inventing a rule. The API validates every body; nothing here is
 * the check.
 */

const MAX_LENGTH = 4000;

/** A field's trimmed text, or nothing when it was left blank. */
export const optionalText = (form: FormData, name: string): string | undefined => {
  const value = form.get(name);
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().slice(0, MAX_LENGTH);
  return trimmed === '' ? undefined : trimmed;
};

/** A required field's text. Blank becomes the empty string, which the API then refuses. */
export const text = (form: FormData, name: string): string => optionalText(form, name) ?? '';

/** A whole number, or nothing. */
export const optionalNumber = (form: FormData, name: string): number | undefined => {
  const value = optionalText(form, name);
  if (value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

/** A checkbox: present means ticked. */
export const flag = (form: FormData, name: string): boolean => form.get(name) !== null;

/** Every ticked value of a group of checkboxes sharing one name. */
export const many = (form: FormData, name: string): string[] =>
  form
    .getAll(name)
    .filter((value): value is string => typeof value === 'string' && value.trim() !== '')
    .map((value) => value.trim());

/** A name in both first-class languages, from `<name>.en` and `<name>.ar`. */
export const bilingual = (form: FormData, name: string): { en: string; ar: string } => ({
  en: text(form, `${name}.en`),
  ar: text(form, `${name}.ar`),
});

/** An optional bilingual text: absent when both languages were left blank. */
export const optionalBilingual = (
  form: FormData,
  name: string,
): { en: string; ar: string } | undefined => {
  const value = bilingual(form, name);
  return value.en === '' && value.ar === '' ? undefined : value;
};

/** Only the entries that hold a value, so an optional field left blank is not sent at all. */
export const defined = <TBody extends Record<string, unknown>>(body: TBody): Partial<TBody> =>
  Object.fromEntries(
    Object.entries(body).filter(([, value]) => value !== undefined),
  ) as Partial<TBody>;

/** Identifiers in a path are always encoded; a value from a form is never trusted as a path. */
export const segment = (form: FormData, name: string): string =>
  encodeURIComponent(text(form, name));

/** Where to send the person back to: a hidden field every form carries. Checked on use. */
export const backOf = (form: FormData): string => text(form, 'back') || '/';
