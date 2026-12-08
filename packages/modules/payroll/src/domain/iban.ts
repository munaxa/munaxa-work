/**
 * International Bank Account Numbers (ISO 13616), as payroll keeps them for the bank transfer list
 * (owner, 8 Dec 2026: "build them all"; ADR-0096).
 *
 * Checked the way every bank checks one: two letters for the country, two check digits, then the
 * account (letters and digits, at most 30), and the whole number modulo 97 equals 1 once the first
 * four characters are moved to the end and each letter becomes two digits (A = 10 ... Z = 35).
 *
 * Only Jordan's length is enforced, because it is the only one checked against a source: 30
 * characters, `JO` + 2 check digits + 4-letter bank code + 4-digit branch + 18-character account,
 * as two sources agree (Wise's and XE's Jordan IBAN pages, checked 8 Dec 2026, both with the
 * example `JO94CBJO0010000000000131000302`). Any other country is held to the ISO shape and the
 * check digits.
 */

export const IBAN_MAX_LENGTH = 34;

const SHAPE = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/;
const JORDAN = /^JO[0-9]{2}[A-Z]{4}[0-9]{4}[A-Z0-9]{18}$/;

export type IbanProblem = 'iban_shape' | 'iban_check_digits' | 'iban_jordan_length';

/** What a person typed, without spaces and in capitals: `jo94 cbjo 0010…` → `JO94CBJO0010…`. */
export const normalizedIban = (typed: string): string => typed.replace(/[\s-]+/g, '').toUpperCase();

/** ISO 7064 MOD 97-10 over the rearranged number, a digit at a time so no big number is built. */
const checkDigitsHold = (iban: string): boolean => {
  const rearranged = `${iban.slice(4)}${iban.slice(0, 4)}`;
  let remainder = 0;
  for (const character of rearranged) {
    const value = character >= 'A' ? String(character.charCodeAt(0) - 55) : character;
    for (const digit of value) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
};

/** The normalized IBAN, or why it cannot be one. */
export const checkedIban = (
  typed: string,
):
  | { readonly ok: true; readonly iban: string }
  | { readonly ok: false; readonly problem: IbanProblem } => {
  const iban = normalizedIban(typed);
  if (!SHAPE.test(iban)) return { ok: false, problem: 'iban_shape' };
  if (iban.startsWith('JO') && !JORDAN.test(iban))
    return { ok: false, problem: 'iban_jordan_length' };
  if (!checkDigitsHold(iban)) return { ok: false, problem: 'iban_check_digits' };
  return { ok: true, iban };
};

/** Grouped in fours, the way it is printed and read aloud: `JO94 CBJO 0010 …`. */
export const ibanInGroups = (iban: string): string => iban.replace(/(.{4})(?=.)/g, '$1 ');

/**
 * Why a name written beside an IBAN (the account holder, the bank) cannot be kept, if it cannot
 * (security review of work#133, L-1). No control or format characters (`\p{Cc}`, `\p{Cf}`): a
 * right-to-left override or a zero-width character can make a different name look like the
 * employee's to whoever compares them. No leading `=`, `+`, `-` or `@`: the list is copied into a
 * bank's spreadsheet, where such a value can turn into a formula (the account code rule, ADR-0090).
 */
export type PayeeNameProblem = 'name_characters' | 'name_formula';

const HIDDEN_CHARACTER = /[\p{Cc}\p{Cf}]/u;
const FORMULA_START = /^[=+\-@]/u;

export const payeeNameProblem = (name: string): PayeeNameProblem | undefined => {
  if (HIDDEN_CHARACTER.test(name)) return 'name_characters';
  return FORMULA_START.test(name.trim()) ? 'name_formula' : undefined;
};
