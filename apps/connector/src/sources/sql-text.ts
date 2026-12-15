import type { Columns, Engine, Preset } from '../config.js';

import { SourceError } from './source.js';

/**
 * The SELECT statements a database source runs. Ready-made layouts for ZKTime (att2000) and ZKBio
 * Time; a table or view with chosen columns; or the customer's own query. Names are checked and
 * quoted, never pasted; the times are always parameters.
 *
 * Every statement returns the same columns: user_number, punch_time, in_out, device, user_name.
 */

const NAME = /^[A-Za-z_][A-Za-z0-9_ ]{0,127}$/;

const quotePart = (engine: Engine, part: string): string => {
  if (!NAME.test(part)) throw new SourceError('database.badName', part);
  if (engine === 'mysql') return `\`${part}\``;
  if (engine === 'postgres') return `"${part}"`;
  return `[${part}]`;
};

/** A table, view or column name, possibly with its schema (dbo.CHECKINOUT). */
export const quoteName = (engine: Engine, name: string): string =>
  name
    .trim()
    .split('.')
    .map((part) => quotePart(engine, part.trim()))
    .join('.');

/** The placeholder for the n-th parameter (1-based) in each engine's own syntax. */
export const placeholder = (engine: Engine, index: number): string => {
  if (engine === 'postgres') return `$${String(index)}`;
  if (engine === 'mysql' || engine === 'access') return '?';
  return `@p${String(index)}`;
};

interface Layout {
  readonly from: string;
  readonly number: string;
  readonly time: string;
  readonly direction: string;
  readonly device: string;
  readonly name: string;
  readonly usersFrom: string;
  readonly usersNumber: string;
  readonly usersName: string;
}

/** Column names as these two products create them. Ideas from their documentation only. */
const PRESET_LAYOUTS: Readonly<Record<Preset, Layout>> = {
  zktime: {
    from: 'CHECKINOUT c INNER JOIN USERINFO u ON u.USERID = c.USERID',
    number: 'u.BADGENUMBER',
    time: 'c.CHECKTIME',
    direction: 'c.CHECKTYPE',
    device: 'c.SENSORID',
    name: 'u.NAME',
    usersFrom: 'USERINFO',
    usersNumber: 'BADGENUMBER',
    usersName: 'NAME',
  },
  zkbiotime: {
    from: 'iclock_transaction t LEFT JOIN personnel_employee e ON e.id = t.emp_id',
    number: 't.emp_code',
    time: 't.punch_time',
    direction: 't.punch_state',
    device: 'COALESCE(t.terminal_alias, t.terminal_sn)',
    name: 'e.first_name',
    usersFrom: 'personnel_employee',
    usersNumber: 'emp_code',
    usersName: 'first_name',
  },
};

const layoutFor = (
  engine: Engine,
  mode: 'preset' | 'table',
  preset: Preset,
  table: string,
  columns: Columns,
): Layout => {
  if (mode === 'preset') return PRESET_LAYOUTS[preset];
  if (columns.number.trim() === '' || columns.time.trim() === '' || table.trim() === '') {
    throw new SourceError('database.columnsMissing');
  }
  const optional = (name: string): string =>
    name.trim() === '' ? 'NULL' : quoteName(engine, name);
  return {
    from: quoteName(engine, table),
    number: quoteName(engine, columns.number),
    time: quoteName(engine, columns.time),
    direction: optional(columns.direction),
    device: optional(columns.device),
    name: optional(columns.name),
    usersFrom: '',
    usersNumber: '',
    usersName: '',
  };
};

const select = (layout: Layout): string =>
  `${layout.number} AS user_number, ${layout.time} AS punch_time, ${layout.direction} AS in_out, ` +
  `${layout.device} AS device, ${layout.name} AS user_name`;

const top = (engine: Engine, rows: number): { readonly head: string; readonly tail: string } =>
  engine === 'sqlserver' || engine === 'access'
    ? { head: `TOP ${String(rows)} `, tail: '' }
    : { head: '', tail: ` LIMIT ${String(rows)}` };

export interface Statement {
  readonly text: string;
  /** Parameter values, in order: wall-clock times as ISO text without an offset. */
  readonly values: readonly string[];
}

export const readStatement = (
  engine: Engine,
  mode: 'preset' | 'table',
  preset: Preset,
  table: string,
  columns: Columns,
  from: string,
  until: string,
  rows: number,
): Statement => {
  const layout = layoutFor(engine, mode, preset, table, columns);
  const limit = top(engine, rows);
  return {
    text:
      `SELECT ${limit.head}${select(layout)} FROM ${layout.from} ` +
      `WHERE ${layout.time} >= ${placeholder(engine, 1)} AND ${layout.time} < ${placeholder(engine, 2)} ` +
      `ORDER BY ${layout.time}${limit.tail}`,
    values: [from, until],
  };
};

export const latestStatement = (
  engine: Engine,
  mode: 'preset' | 'table',
  preset: Preset,
  table: string,
  columns: Columns,
): { readonly latest: string; readonly count: string } => {
  const layout = layoutFor(engine, mode, preset, table, columns);
  const limit = top(engine, 3);
  return {
    latest: `SELECT ${limit.head}${select(layout)} FROM ${layout.from} ORDER BY ${layout.time} DESC${limit.tail}`,
    count: `SELECT COUNT(*) AS n FROM ${layout.from}`,
  };
};

export const usersStatement = (
  engine: Engine,
  mode: 'preset' | 'table',
  preset: Preset,
  table: string,
  columns: Columns,
): string => {
  const layout = layoutFor(engine, mode, preset, table, columns);
  if (mode === 'preset') {
    return `SELECT ${layout.usersNumber} AS user_number, ${layout.usersName} AS user_name FROM ${layout.usersFrom}`;
  }
  return `SELECT DISTINCT ${layout.number} AS user_number, ${layout.name} AS user_name FROM ${layout.from}`;
};

const FORBIDDEN =
  /\b(insert|update|delete|merge|drop|alter|create|truncate|exec|execute|grant|revoke|into|call|attach|copy|pragma|set|openquery|openrowset|opendatasource|openxml|waitfor|dblink\w*|lo_\w+|pg_read\w*|pg_write\w*|pg_ls_dir|pg_sleep\w*|pg_terminate_backend|pg_cancel_backend|nextval|setval|sleep|benchmark|load_file|outfile|dumpfile|get_lock|database|procedure|handler|lock|unlock|for\s+update|for\s+share)\b|\b(xp|sp)_\w+|\\\\/i;

/**
 * Access only: a query may not reach another file (`IN 'path'`, `[;DATABASE=path]`) or a network
 * path, which would let the settings page make Windows open files elsewhere (review M-1).
 */
const ACCESS_FORBIDDEN = /\bin\s*['"]|database\s*=|\\\\|\[\s*;/i;

/**
 * The customer's own query, checked to be one SELECT. `@last_sent` is replaced by a parameter:
 * the wall-clock time reading starts from. The transaction around it is rolled back anyway; this
 * check is what lets the page say so before it runs.
 */
export const ownQuery = (engine: Engine, query: string, from: string): Statement => {
  const text = query.trim().replace(/;\s*$/, '');
  if (!/^(select|with)\b/i.test(text) || text.includes(';')) {
    throw new SourceError('database.onlySelect');
  }
  const stripped = text.replace(/'(?:[^']|'')*'/g, "''");
  if (FORBIDDEN.test(stripped.replace(/@last_sent/gi, ''))) {
    throw new SourceError('database.onlySelect');
  }
  // On the raw text: a path is written inside quotes, which the check above does not look into.
  if (engine === 'access' && ACCESS_FORBIDDEN.test(text)) {
    throw new SourceError('database.onlySelect');
  }
  const uses = text.match(/@last_sent/gi)?.length ?? 0;
  if (uses === 0) throw new SourceError('database.noLastSent');
  if (engine === 'sqlserver') {
    return { text: text.replace(/@last_sent/gi, '@p1'), values: [from] };
  }
  if (engine === 'postgres') return { text: text.replace(/@last_sent/gi, '$1'), values: [from] };
  return {
    text: text.replace(/@last_sent/gi, '?'),
    values: Array.from({ length: uses }, () => from),
  };
};
