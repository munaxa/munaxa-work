import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { columnLetter, escapeXml, excelDate, sheetNames, writeXlsx } from './xlsx';
import { crc32 } from './zip';

/**
 * The Excel writer: the file must open in Excel, LibreOffice and Google Sheets, and nothing a
 * person typed may become a formula or break the file.
 */

/** The entries of a stored zip, read back by walking its local headers. */
const entriesOf = (bytes: Uint8Array): Map<string, string> => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map<string, string>();
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const method = view.getUint16(at + 8, true);
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const extra = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + nameLength));
    const start = at + 30 + nameLength + extra;
    const data = bytes.subarray(start, start + size);
    const body = method === 0 ? data : inflateRawSync(data);
    out.set(name, new TextDecoder().decode(body));
    at = start + size;
  }
  return out;
};

const book = (rightToLeft: boolean) =>
  writeXlsx(
    {
      rightToLeft,
      author: 'Munaxa Work',
      sheets: [
        {
          name: 'People',
          heading: ['Employee list', 'Made on 7 Dec 2026 · Munaxa Work'],
          columns: [
            { header: 'Name' },
            { header: 'Start date', kind: 'date' },
            { header: 'Hours', kind: 'decimal' },
            { header: 'Net', kind: 'money', decimals: 3 },
          ],
          rows: [
            ['=SUM(1)', '2026-01-31', 7.5, '512.250'],
            ['Ali <&> "Omar"', undefined, undefined, undefined],
          ],
        },
      ],
    },
    new Date('2026-12-07T10:00:00Z'),
  );

describe('the xlsx file', () => {
  it('is a zip with the parts Excel needs', () => {
    const entries = entriesOf(book(false));
    expect([...entries.keys()]).toEqual(
      expect.arrayContaining([
        '[Content_Types].xml',
        '_rels/.rels',
        'xl/workbook.xml',
        'xl/_rels/workbook.xml.rels',
        'xl/styles.xml',
        'xl/worksheets/sheet1.xml',
        'docProps/core.xml',
      ]),
    );
  });

  it('writes what a person typed as text, never as a formula', () => {
    const sheet = entriesOf(book(false)).get('xl/worksheets/sheet1.xml') ?? '';
    expect(sheet).not.toContain('<f>');
    expect(sheet).toContain('t="inlineStr"');
    expect(sheet).toContain('=SUM(1)');
    expect(sheet).toContain('Ali &lt;&amp;&gt; &quot;Omar&quot;');
  });

  it('writes dates and numbers as numbers', () => {
    const sheet = entriesOf(book(false)).get('xl/worksheets/sheet1.xml') ?? '';
    expect(sheet).toContain(`<v>${String(excelDate('2026-01-31'))}</v>`);
    expect(sheet).toContain('<v>7.5</v>');
    expect(sheet).toContain('<v>512.250</v>');
  });

  it('turns the sheet right to left for Arabic, and freezes and filters the header', () => {
    const arabic = entriesOf(book(true)).get('xl/worksheets/sheet1.xml') ?? '';
    const english = entriesOf(book(false)).get('xl/worksheets/sheet1.xml') ?? '';
    expect(arabic).toContain('rightToLeft="1"');
    expect(english).not.toContain('rightToLeft');
    expect(english).toContain('state="frozen"');
    expect(english).toContain('<autoFilter');
  });
});

describe('the pieces', () => {
  it('drops characters XML cannot carry', () => {
    expect(escapeXml('a\u0000b\u0007c\td')).toBe('abc\td');
  });

  it('names columns as Excel does', () => {
    expect(columnLetter(0)).toBe('A');
    expect(columnLetter(25)).toBe('Z');
    expect(columnLetter(26)).toBe('AA');
    expect(columnLetter(701)).toBe('ZZ');
    expect(columnLetter(702)).toBe('AAA');
  });

  it('makes sheet names Excel accepts: short, unique, without its forbidden characters', () => {
    const names = sheetNames(['A/B', 'A/B', 'x'.repeat(40), '']);
    expect(names.every((name) => name.length > 0 && name.length <= 31)).toBe(true);
    expect(names.some((name) => /[\\/?*[\]:]/u.test(name))).toBe(false);
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(names.length);
  });

  it('counts dates from Excel’s day zero', () => {
    expect(excelDate('1900-03-01')).toBe(61);
    expect(excelDate('2026-12-07')).toBe(46363);
    expect(excelDate('not a date')).toBeUndefined();
  });

  it('checks the zip with the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
});
