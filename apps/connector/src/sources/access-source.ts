import { spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

import MDBReader from 'mdb-reader';

import type { DatabaseSettings } from '../config.js';
import type { RawReading } from '../normalize.js';
import { wallText } from '../time-zone.js';

import {
  MAX_ROWS,
  SourceError,
  type DeviceUserRow,
  type Source,
  type SourceTest,
} from './source.js';
import { ownQuery } from './sql-text.js';

/**
 * An Access file (.mdb / .accdb), such as ZKTime's att2000.mdb. The file is only ever read: the
 * ready-made layout and a chosen table are read by a JavaScript reader that cannot write, and an
 * own query runs through Windows' own Access engine (Jet/ACE), opened read-only.
 *
 * Times in Access are wall-clock times; they are handed over as such.
 */

type Row = Record<string, unknown>;

/**
 * Only a file on this computer's own drives: never a network path (\\server\share, //server) or a
 * device path (\\?\, \\.\), which would make the service open files elsewhere (review M-1).
 */
export const isLocalFile = (file: string, platform: string = process.platform): boolean => {
  if (/^[\\/]{2}/.test(file)) return false;
  return platform !== 'win32' || /^[A-Za-z]:[\\/]/.test(file);
};

const tableRows = (reader: MDBReader, name: string, columns?: readonly string[]): Row[] => {
  const found = reader.getTableNames().find((table) => table.toLowerCase() === name.toLowerCase());
  if (found === undefined) throw new SourceError('access.noTable', name);
  const table = reader.getTable(found);
  const wanted = columns?.map(
    (column) =>
      table.getColumnNames().find((have) => have.toLowerCase() === column.toLowerCase()) ?? column,
  );
  return table.getData(wanted === undefined ? {} : { columns: wanted }) as Row[];
};

const pick = (row: Row, column: string): unknown => {
  if (column === '') return undefined;
  const key = Object.keys(row).find((have) => have.toLowerCase() === column.toLowerCase());
  return key === undefined ? undefined : row[key];
};

/**
 * Runs one SELECT through the 32-bit Access engine (Microsoft.Jet.OLEDB.4.0, which ZKTime itself
 * needs, or ACE when installed), read-only, and answers its rows as JSON. Windows only.
 */
const POWERSHELL = String.raw`
$ErrorActionPreference = 'Stop'
$in = [Console]::In.ReadToEnd() | ConvertFrom-Json
$providers = @('Microsoft.ACE.OLEDB.12.0', 'Microsoft.Jet.OLEDB.4.0')
$conn = $null
foreach ($p in $providers) {
  try {
    $c = New-Object System.Data.OleDb.OleDbConnection("Provider=$p;Data Source=$($in.file);Mode=Read;Jet OLEDB:Database Password=$($in.password)")
    $c.Open(); $conn = $c; break
  } catch { }
}
if ($conn -eq $null) { throw 'No Access engine could open the file.' }
$cmd = $conn.CreateCommand(); $cmd.CommandText = $in.text
foreach ($v in $in.values) { $null = $cmd.Parameters.AddWithValue('?', [DateTime]::Parse($v)) }
$reader = $cmd.ExecuteReader(); $rows = New-Object System.Collections.ArrayList
while ($reader.Read() -and $rows.Count -lt ${String(MAX_ROWS)}) {
  $r = @{}; for ($i = 0; $i -lt $reader.FieldCount; $i++) {
    $v = $reader.GetValue($i)
    if ($v -is [DateTime]) { $v = $v.ToString('yyyy-MM-dd HH:mm:ss') }
    elseif ($v -is [DBNull]) { $v = $null }
    $r[$reader.GetName($i).ToLower()] = $v
  }
  $null = $rows.Add($r)
}
$conn.Close(); ConvertTo-Json -InputObject @($rows) -Compress -Depth 3
`;

const runAccessQuery = (
  file: string,
  password: string,
  text: string,
  values: readonly string[],
): Promise<Row[]> =>
  new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      reject(new SourceError('access.windowsOnly'));
      return;
    }
    const shell = `${process.env['SystemRoot'] ?? 'C:\\Windows'}\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe`;
    const child = spawn(shell, ['-NoProfile', '-NonInteractive', '-Command', POWERSHELL], {
      windowsHide: true,
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString('utf8')));
    child.stderr.on('data', (chunk: Buffer) => (err += chunk.toString('utf8')));
    child.on('error', (error) => reject(new SourceError('access.queryFailed', error.message)));
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new SourceError('access.queryFailed', err.trim().slice(0, 300)));
        return;
      }
      try {
        resolve(out.trim() === '' ? [] : (JSON.parse(out) as Row[]));
      } catch {
        reject(new SourceError('access.queryFailed'));
      }
    });
    child.stdin.end(JSON.stringify({ file, password, text, values }));
  });

export class AccessSource implements Source {
  public readonly wallClockDates = true;

  public constructor(
    private readonly settings: DatabaseSettings,
    private readonly password: string,
    private readonly zone: string,
  ) {}

  private reader(): MDBReader {
    const file = this.settings.accessFile.trim();
    if (file === '') throw new SourceError('access.noFile');
    if (!isLocalFile(file)) throw new SourceError('access.localOnly');
    try {
      statSync(file);
      return new MDBReader(
        readFileSync(file),
        this.password === '' ? {} : { password: this.password },
      );
    } catch (error) {
      throw new SourceError(
        'access.cannotOpen',
        error instanceof Error ? error.message : undefined,
      );
    }
  }

  /** Every punch in the file, as raw readings. */
  private all(): RawReading[] {
    const s = this.settings;
    const reader = this.reader();
    if (s.mode === 'preset') {
      const users = new Map<unknown, Row>(
        tableRows(reader, 'USERINFO', ['USERID', 'BADGENUMBER', 'NAME']).map((row) => [
          pick(row, 'USERID'),
          row,
        ]),
      );
      return tableRows(reader, 'CHECKINOUT', ['USERID', 'CHECKTIME', 'CHECKTYPE', 'SENSORID']).map(
        (row) => {
          const user = users.get(pick(row, 'USERID'));
          return {
            number: user === undefined ? undefined : pick(user, 'BADGENUMBER'),
            time: pick(row, 'CHECKTIME'),
            direction: pick(row, 'CHECKTYPE'),
            device: pick(row, 'SENSORID'),
            name: user === undefined ? undefined : pick(user, 'NAME'),
          };
        },
      );
    }
    const c = s.columns;
    if (s.table.trim() === '' || c.number.trim() === '' || c.time.trim() === '') {
      throw new SourceError('database.columnsMissing');
    }
    return tableRows(reader, s.table.trim()).map((row) => ({
      number: pick(row, c.number.trim()),
      time: pick(row, c.time.trim()),
      direction: pick(row, c.direction.trim()),
      device: pick(row, c.device.trim()),
      name: pick(row, c.name.trim()),
    }));
  }

  public async read(from: Date, until: Date): Promise<readonly RawReading[]> {
    const s = this.settings;
    if (s.mode === 'query') {
      const statement = ownQuery('access', s.query, wallText(from, this.zone).replace(' ', 'T'));
      if (!isLocalFile(s.accessFile.trim())) throw new SourceError('access.localOnly');
      const rows = await runAccessQuery(
        s.accessFile.trim(),
        this.password,
        statement.text,
        statement.values,
      );
      // Text times from the Access engine are wall-clock times already; normalise reads them so.
      return rows.map((row) => ({
        number: row['user_number'],
        time: row['punch_time'],
        direction: row['in_out'],
        device: row['device'],
        name: row['user_name'],
      }));
    }
    // A Date from this reader carries the wall-clock fields as UTC; compare the same way.
    const low = new Date(`${wallText(from, this.zone).replace(' ', 'T')}:00Z`).getTime();
    const high = new Date(`${wallText(until, this.zone).replace(' ', 'T')}:00Z`).getTime();
    return this.all()
      .filter((row) => {
        const time = row.time instanceof Date ? row.time.getTime() : Number.NaN;
        return time >= low && time < high;
      })
      .sort((a, b) => (a.time as Date).getTime() - (b.time as Date).getTime())
      .slice(0, MAX_ROWS);
  }

  public async users(): Promise<readonly DeviceUserRow[]> {
    if (this.settings.mode === 'preset') {
      return tableRows(this.reader(), 'USERINFO', ['BADGENUMBER', 'NAME']).map((row) => ({
        number: pick(row, 'BADGENUMBER'),
        name: pick(row, 'NAME'),
      }));
    }
    const since = new Date(Date.now() - 30 * 86_400_000);
    const seen = new Map<string, unknown>();
    for (const row of await this.read(since, new Date())) seen.set(String(row.number), row.name);
    return [...seen].map(([number, name]) => ({ number, name }));
  }

  public async test(): Promise<SourceTest> {
    if (this.settings.mode === 'query') {
      const rows = await this.read(new Date(Date.now() - 2 * 86_400_000), new Date());
      return { count: rows.length, latest: rows.slice(-3).reverse() };
    }
    const all = this.all().filter((row) => row.time instanceof Date);
    all.sort((a, b) => (b.time as Date).getTime() - (a.time as Date).getTime());
    return { count: all.length, latest: all.slice(0, 3) };
  }

  public async close(): Promise<void> {
    // The file is read whole each time and nothing stays open.
  }
}
