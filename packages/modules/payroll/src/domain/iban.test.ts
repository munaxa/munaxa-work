import { describe, expect, it } from 'vitest';

import { checkedIban, ibanInGroups, normalizedIban, payeeNameProblem } from './iban.js';

/** The published Jordan example (Wise, XE), and two well-known ISO examples. */
const JORDAN = 'JO94CBJO0010000000000131000302';

describe('IBAN (ISO 13616)', () => {
  it('accepts the CBJ example however it was typed', () => {
    expect(checkedIban(JORDAN)).toEqual({ ok: true, iban: JORDAN });
    expect(checkedIban('jo94 cbjo 0010 0000 0000 0131 0003 02')).toEqual({
      ok: true,
      iban: JORDAN,
    });
    expect(normalizedIban(' jo94-cbjo ')).toBe('JO94CBJO');
  });

  it('accepts other countries by shape and check digits', () => {
    expect(checkedIban('GB82 WEST 1234 5698 7654 32').ok).toBe(true);
    expect(checkedIban('DE89 3704 0044 0532 0130 00').ok).toBe(true);
  });

  it('refuses a wrong check digit, a wrong Jordan length and a wrong shape', () => {
    expect(checkedIban('JO95CBJO0010000000000131000302')).toEqual({
      ok: false,
      problem: 'iban_check_digits',
    });
    expect(checkedIban('JO94CBJO001000000000013100030')).toEqual({
      ok: false,
      problem: 'iban_jordan_length',
    });
    expect(checkedIban('1234')).toEqual({ ok: false, problem: 'iban_shape' });
    expect(checkedIban('')).toEqual({ ok: false, problem: 'iban_shape' });
  });

  it('prints in groups of four', () => {
    expect(ibanInGroups(JORDAN)).toBe('JO94 CBJO 0010 0000 0000 0131 0003 02');
  });

  it('refuses names with control, format or bidi characters, or a formula start', () => {
    expect(payeeNameProblem('Layla Haddad')).toBeUndefined();
    expect(payeeNameProblem('ليلى حداد')).toBeUndefined();
    expect(payeeNameProblem('Layla-Haddad')).toBeUndefined();
    expect(payeeNameProblem('Layla\u202EHaddad')).toBe('name_characters');
    expect(payeeNameProblem('Layla\u200DHaddad')).toBe('name_characters');
    expect(payeeNameProblem('Layla\u0085')).toBe('name_characters');
    expect(payeeNameProblem('Layla\tHaddad')).toBe('name_characters');
    for (const start of ['=', '+', '-', '@']) {
      expect(payeeNameProblem(` ${start}SUM(1)`)).toBe('name_formula');
    }
  });
});
