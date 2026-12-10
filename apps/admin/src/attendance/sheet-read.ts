import { inflateRawSync } from 'node:zlib';

/**
 * Reading the rows of an uploaded sheet (owner, 10 Dec 2026: "add a template to download then
 * fill then import"): the first worksheet of an Excel file, or a CSV file saved from one.
 *
 * Only what a filled template needs: the cells' text, in order. Formulas give their last value,
 * dates typed as dates arrive as Excel day numbers and times as fractions of a day, which the
 * import turns back into text (`excelDate`, `excelTime`). Bounded: a file over 2 MB or a sheet
 * over 5,000 rows is refused rather than read.
 */

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
export const MAX_ROWS = 5000;

export type SheetRows = readonly (readonly string[])[];

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL = 0x06054b50;

/** One file inside a zip, inflated; undefined when it is not there. */
const entryOf = (zip: Buffer, wanted: string): string | undefined => {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== END_OF_CENTRAL) end -= 1;
  if (end < 0) return undefined;
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  for (let index = 0; index < count; index += 1) {
    if (zip.readUInt32LE(at) !== CENTRAL_HEADER) return undefined;
    const method = zip.readUInt16LE(at + 10);
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const extra = zip.readUInt16LE(at + 30);
    const comment = zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    if (name === wanted) {
      if (zip.readUInt32LE(local) !== LOCAL_HEADER) return undefined;
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const body = zip.subarray(start, start + size);
      return (method === 0 ? body : inflateRawSync(body)).toString('utf8');
    }
    at += 46 + nameLength + extra + comment;
  }
  return undefined;
};

const unescapeXml = (text: string): string =>
  text
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&#(\d+);/gu, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/gu, '&');

/** The text runs of one string item, joined. */
const textOf = (item: string): string =>
  unescapeXml([...item.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/gu)].map((run) => run[1]).join(''));

const sharedStrings = (xml: string | undefined): readonly string[] =>
  xml === undefined
    ? []
    : [...xml.matchAll(/<si>([\s\S]*?)<\/si>/gu)].map((item) => textOf(item[1] ?? ''));

/** A column's index from a cell reference such as "C12". */
const columnOf = (reference: string): number => {
  let column = 0;
  for (const letter of reference.replace(/\d+/u, ''))
    column = column * 26 + letter.charCodeAt(0) - 64;
  return column - 1;
};

const cellText = (attributes: string, body: string, shared: readonly string[]): string => {
  const type = /\bt="([^"]+)"/u.exec(attributes)?.[1];
  if (type === 'inlineStr') return textOf(body);
  const value = unescapeXml(/<v>([^<]*)<\/v>/u.exec(body)?.[1] ?? '');
  return type === 's' ? (shared[Number(value)] ?? '') : value;
};

const xlsxRows = (bytes: Buffer): SheetRows | undefined => {
  const sheet = entryOf(bytes, 'xl/worksheets/sheet1.xml');
  if (sheet === undefined) return undefined;
  const shared = sharedStrings(entryOf(bytes, 'xl/sharedStrings.xml'));
  const rows: string[][] = [];
  for (const row of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/gu)) {
    const cells: string[] = [];
    for (const cell of (row[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gu)) {
      const attributes = cell[1] ?? '';
      const reference = /\br="([A-Z]+\d+)"/u.exec(attributes)?.[1];
      const index = reference === undefined ? cells.length : columnOf(reference);
      cells[index] = cellText(attributes, cell[2] ?? '', shared).trim();
    }
    rows.push(Array.from(cells, (value) => value ?? ''));
    if (rows.length > MAX_ROWS) return undefined;
  }
  return rows;
};

/** One CSV line into cells, honouring quotes. */
const csvCells = (line: string): string[] => {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted && char === '"' && line[index + 1] === '"') {
      current += '"';
      index += 1;
    } else if (char === '"') quoted = !quoted;
    else if (!quoted && (char === ',' || char === ';')) {
      cells.push(current.trim());
      current = '';
    } else current += char;
  }
  cells.push(current.trim());
  return cells;
};

const csvRows = (bytes: Buffer): SheetRows | undefined => {
  const lines = bytes
    .toString('utf8')
    .replace(/^\uFEFF/u, '')
    .split(/\r?\n/u);
  return lines.length > MAX_ROWS ? undefined : lines.map(csvCells);
};

/** The rows of an uploaded file, or undefined when it is not a readable sheet. */
export const readSheet = (bytes: Buffer): SheetRows | undefined => {
  if (bytes.length === 0 || bytes.length > MAX_UPLOAD_BYTES) return undefined;
  try {
    return bytes.readUInt32LE(0) === LOCAL_HEADER ? xlsxRows(bytes) : csvRows(bytes);
  } catch {
    return undefined;
  }
};

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** The date when it is one on the calendar (no 30 February). */
const realDate = (date: string): string | undefined => {
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
    ? date
    : undefined;
};

/** A date cell as `YYYY-MM-DD`: typed text (also day/month/year), or an Excel day number. */
export const excelDate = (value: string): string | undefined => {
  if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) return realDate(value);
  const slashed = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/u.exec(value);
  if (slashed !== null) {
    return realDate(
      `${slashed[3] ?? ''}-${(slashed[2] ?? '').padStart(2, '0')}-${(slashed[1] ?? '').padStart(2, '0')}`,
    );
  }
  const serial = Number(value);
  if (!Number.isFinite(serial) || serial < 20_000 || serial > 80_000) return undefined;
  return new Date(EXCEL_EPOCH + Math.floor(serial) * 86_400_000).toISOString().slice(0, 10);
};

/** A time cell as `HH:MM`: typed text, or an Excel fraction of a day. */
export const excelTime = (value: string): string | undefined => {
  const typed = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/u.exec(value);
  if (typed !== null) return `${(typed[1] ?? '').padStart(2, '0')}:${typed[2] ?? ''}`;
  const fraction = Number(value);
  if (!Number.isFinite(fraction) || fraction < 0 || fraction >= 1) return undefined;
  const minutes = Math.round(fraction * 1440) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
};
