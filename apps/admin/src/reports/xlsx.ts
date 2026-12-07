import { zip } from './zip';

/**
 * An Excel workbook (`.xlsx`, Office Open XML), written from typed columns.
 *
 * Every report is one or more sheets of rows under a header. Each column says what it holds, and
 * the cell is written as that: a date is a real Excel date (so it sorts and filters as one), an
 * amount is a number with its currency's decimals, a count is an integer. Text is written as an
 * inline string, never as a formula, so a name that starts with `=` stays a name.
 *
 * An Arabic report is a right-to-left sheet. Each sheet has a title block (report, company,
 * period, when it was made), a frozen header row and a filter on every column.
 */

export type ColumnKind = 'text' | 'date' | 'integer' | 'decimal' | 'money' | 'percent';

export interface Column {
  readonly header: string;
  readonly kind?: ColumnKind;
  /** Characters, roughly. Defaults by kind. */
  readonly width?: number;
  /** For `money`: the currency's decimals (JOD has 3). Defaults to 2. */
  readonly decimals?: number;
}

/**
 * A cell value. `undefined` is an empty cell. A date is `YYYY-MM-DD` (time ignored); a money value
 * is the decimal string the API publishes (`"250.000"`), kept exact; a percent is a fraction
 * (`0.125` is 12.5%).
 */
export type CellValue = string | number | undefined;

export interface Sheet {
  readonly name: string;
  /** Lines above the table: the first is the title, the rest are notes. */
  readonly heading: readonly string[];
  readonly columns: readonly Column[];
  readonly rows: readonly (readonly CellValue[])[];
}

export interface Workbook {
  readonly sheets: readonly Sheet[];
  readonly rightToLeft: boolean;
  readonly author?: string;
}

const encoder = new TextEncoder();

/** Characters XML 1.0 cannot carry at all. Dropped rather than escaped: there is no escape. */
const allowedInXml = (code: number): boolean =>
  code === 0x09 ||
  code === 0x0a ||
  code === 0x0d ||
  (code >= 0x20 && code !== 0xfffe && code !== 0xffff);

const xmlSafe = (value: string): string =>
  [...value].filter((character) => allowedInXml(character.codePointAt(0) ?? 0)).join('');

export const escapeXml = (value: string): string =>
  xmlSafe(value)
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');

/** `0` → `A`, `25` → `Z`, `26` → `AA`. */
export const columnLetter = (index: number): string => {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    const rest = (n - 1) % 26;
    letters = String.fromCharCode(65 + rest) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
};

/** Excel's own rules for a sheet name: 31 characters, none of `[]:*?/\`, unique in the book. */
export const sheetNames = (names: readonly string[]): string[] => {
  const used = new Set<string>();
  return names.map((raw, index) => {
    const base =
      raw
        .replace(/[[\]:*?/\\]/gu, ' ')
        .trim()
        .slice(0, 31) || `Sheet ${String(index + 1)}`;
    let name = base;
    let n = 2;
    while (used.has(name.toLowerCase())) {
      const suffix = ` (${String(n)})`;
      name = base.slice(0, 31 - suffix.length) + suffix;
      n += 1;
    }
    used.add(name.toLowerCase());
    return name;
  });
};

/** Days since 1899-12-30, Excel's serial date. Undefined for anything that is not a date. */
export const excelDate = (value: string): number | undefined => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value);
  if (match === null) return undefined;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(ms)) return undefined;
  return Math.round((ms - Date.UTC(1899, 11, 30)) / 86_400_000);
};

// Style indexes into `cellXfs` below. Kept beside the XML that defines them.
const STYLE = {
  plain: 0,
  header: 1,
  title: 2,
  date: 3,
  integer: 4,
  decimal: 5,
  money2: 6,
  money3: 7,
  percent: 8,
  note: 9,
  money0: 10,
} as const;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0.000"/><numFmt numFmtId="166" formatCode="0.0%"/><numFmt numFmtId="167" formatCode="#,##0.00"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="14"/><name val="Calibri"/><family val="2"/></font><font><i/><sz val="10"/><color rgb="FF595959"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF5A1E2C"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="11">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const textCell = (ref: string, value: string, style: number): string =>
  `<c r="${ref}" t="inlineStr"${style === 0 ? '' : ` s="${String(style)}"`}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;

const numberCell = (ref: string, value: string, style: number): string =>
  `<c r="${ref}"${style === 0 ? '' : ` s="${String(style)}"`}><v>${value}</v></c>`;

const NUMERIC = /^-?\d+(?:\.\d+)?$/u;

const moneyStyle = (decimals: number | undefined): number =>
  decimals === 3 ? STYLE.money3 : decimals === 0 ? STYLE.money0 : STYLE.money2;

const NUMBER_STYLE: Readonly<Record<Exclude<ColumnKind, 'text' | 'date' | 'money'>, number>> = {
  integer: STYLE.integer,
  decimal: STYLE.decimal,
  percent: STYLE.percent,
};

const styleOf = (column: Column): number => {
  const kind = column.kind ?? 'text';
  if (kind === 'money') return moneyStyle(column.decimals);
  if (kind === 'text' || kind === 'date') return STYLE.plain;
  return NUMBER_STYLE[kind];
};

/** The value as a number literal, or nothing when it is not one. */
const numberLiteral = (value: string | number): string | undefined => {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : undefined;
  const trimmed = value.trim();
  return NUMERIC.test(trimmed) ? trimmed : undefined;
};

/** One cell, written as its column says. A value that is not what the column promises is text. */
const cellXml = (ref: string, value: CellValue, column: Column): string => {
  if (value === undefined || value === '') return '';
  const kind = column.kind ?? 'text';
  if (kind === 'date') {
    const serial = typeof value === 'string' ? excelDate(value) : undefined;
    return serial === undefined
      ? textCell(ref, String(value), 0)
      : numberCell(ref, String(serial), STYLE.date);
  }
  const literal = kind === 'text' ? undefined : numberLiteral(value);
  return literal === undefined
    ? textCell(ref, String(value), 0)
    : numberCell(ref, literal, styleOf(column));
};

const defaultWidth = (column: Column): number => {
  if (column.width !== undefined) return column.width;
  switch (column.kind) {
    case 'date':
      return 12;
    case 'integer':
    case 'percent':
      return 11;
    case 'decimal':
    case 'money':
      return 14;
    default:
      return 22;
  }
};

const rowsXml = (sheet: Sheet, headerRow: number): string[] => {
  const rows = sheet.heading.map((line, index) => {
    const r = String(index + 1);
    return `<row r="${r}">${textCell(`A${r}`, line, index === 0 ? STYLE.title : STYLE.note)}</row>`;
  });
  const header = sheet.columns
    .map((column, index) =>
      textCell(`${columnLetter(index)}${String(headerRow)}`, column.header, STYLE.header),
    )
    .join('');
  rows.push(`<row r="${String(headerRow)}" ht="30" customHeight="1">${header}</row>`);
  sheet.rows.forEach((row, rowIndex) => {
    const r = String(headerRow + 1 + rowIndex);
    const cells = sheet.columns
      .map((column, index) => cellXml(`${columnLetter(index)}${r}`, row[index], column))
      .join('');
    rows.push(`<row r="${r}">${cells}</row>`);
  });
  return rows;
};

const colsXml = (sheet: Sheet): string =>
  sheet.columns
    .map(
      (column, index) =>
        `<col min="${String(index + 1)}" max="${String(index + 1)}" width="${String(defaultWidth(column))}" customWidth="1"/>`,
    )
    .join('');

const sheetXml = (sheet: Sheet, rightToLeft: boolean): string => {
  const headerRow = sheet.heading.length + 2;
  const lastColumn = columnLetter(Math.max(0, sheet.columns.length - 1));
  const lastRow = headerRow + sheet.rows.length;
  const cols = colsXml(sheet);
  const filter =
    sheet.columns.length === 0
      ? ''
      : `<autoFilter ref="A${String(headerRow)}:${lastColumn}${String(lastRow)}"/>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<dimension ref="A1:${lastColumn}${String(lastRow)}"/>
<sheetViews><sheetView workbookViewId="0"${rightToLeft ? ' rightToLeft="1"' : ''}><pane ySplit="${String(headerRow)}" topLeftCell="A${String(headerRow + 1)}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
${cols === '' ? '' : `<cols>${cols}</cols>`}
<sheetData>${rowsXml(sheet, headerRow).join('')}</sheetData>
${filter}
<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
};

const quotedSheet = (name: string): string => `'${name.replace(/'/gu, "''")}'`;

const contentTypesXml = (
  count: number,
): string => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
${Array.from({ length: count }, (_, i) => `<Override PartName="/xl/worksheets/sheet${String(i + 1)}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
</Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`;

/** Excel's hidden name for each sheet's filter range, which it expects beside an `autoFilter`. */
const filterNames = (sheets: readonly Sheet[], names: readonly string[]): string =>
  sheets
    .map((sheet, i) => {
      if (sheet.columns.length === 0) return '';
      const headerRow = sheet.heading.length + 2;
      const lastRow = headerRow + sheet.rows.length;
      const last = columnLetter(sheet.columns.length - 1);
      return `<definedName name="_xlnm._FilterDatabase" localSheetId="${String(i)}" hidden="1">${escapeXml(quotedSheet(names[i] ?? ''))}!$A$${String(headerRow)}:$${last}$${String(lastRow)}</definedName>`;
    })
    .join('');

const workbookXml = (sheets: readonly Sheet[], names: readonly string[]): string => {
  const filters = filterNames(sheets, names);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<bookViews><workbookView/></bookViews>
<sheets>${names.map((name, i) => `<sheet name="${escapeXml(name)}" sheetId="${String(i + 1)}" r:id="rId${String(i + 1)}"/>`).join('')}</sheets>
${filters === '' ? '' : `<definedNames>${filters}</definedNames>`}
</workbook>`;
};

const workbookRelsXml = (
  count: number,
): string => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${Array.from({ length: count }, (_, i) => `<Relationship Id="rId${String(i + 1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${String(i + 1)}.xml"/>`).join('\n')}
<Relationship Id="rId${String(count + 1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const coreXml = (
  title: string,
  author: string,
  at: Date,
): string => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${escapeXml(title)}</dc:title>
<dc:creator>${escapeXml(author)}</dc:creator>
<dcterms:created xsi:type="dcterms:W3CDTF">${at.toISOString().replace(/\.\d{3}Z$/u, 'Z')}</dcterms:created>
</cp:coreProperties>`;

const EMPTY: Sheet = { name: 'Report', heading: [], columns: [], rows: [] };

/** The workbook as `.xlsx` bytes. */
export const writeXlsx = (book: Workbook, at: Date = new Date()): Uint8Array => {
  const sheets = book.sheets.length === 0 ? [EMPTY] : book.sheets;
  const names = sheetNames(sheets.map((sheet) => sheet.name));
  const text = (name: string, xml: string) => ({ name, data: encoder.encode(xml) });

  return zip(
    [
      text('[Content_Types].xml', contentTypesXml(sheets.length)),
      text('_rels/.rels', ROOT_RELS),
      text(
        'docProps/core.xml',
        coreXml(sheets[0]?.heading[0] ?? 'Report', book.author ?? 'Munaxa Work', at),
      ),
      text('xl/workbook.xml', workbookXml(sheets, names)),
      text('xl/_rels/workbook.xml.rels', workbookRelsXml(sheets.length)),
      text('xl/styles.xml', STYLES_XML),
      ...sheets.map((sheet, i) =>
        text(
          `xl/worksheets/sheet${String(i + 1)}.xml`,
          sheetXml({ ...sheet, name: names[i] ?? sheet.name }, book.rightToLeft),
        ),
      ),
    ],
    at,
  );
};

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
