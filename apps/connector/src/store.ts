import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';

/**
 * The connector's own small database (SQLite, built into Node), in the data folder:
 *
 * - `queue`: readings waiting to be sent: when the internet is down, and while a number matches
 *   nobody, for up to the days the settings say (30 by default).
 * - `done`: references already answered, so a reading read again is never sent twice (62 days).
 * - `log`: what the connector did, kept for 90 days (the Activity log page).
 * - `users`: the Employees check, as last asked.
 * - `state`: where reading got to, and the latest counts.
 */

export interface Reading {
  readonly ref: string;
  readonly number: string;
  /** ISO 8601 with the device zone's offset. */
  readonly at: string;
  readonly atMs: number;
  readonly direction: string;
  readonly device?: string;
  readonly name?: string;
}

export interface Queued extends Reading {
  readonly queuedMs: number;
  readonly attempts: number;
  readonly lastResult?: string;
}

export type LogKind = 'sync' | 'problem' | 'settings';

export interface LogEntry {
  readonly atMs: number;
  readonly kind: LogKind;
  readonly key: string;
  readonly params: Readonly<Record<string, string | number>>;
}

export interface DeviceUser {
  readonly number: string;
  readonly name?: string;
  readonly matched: boolean;
  /** HR marked the number as not an employee in Munaxa Work (kept as matched = 2). */
  readonly ignored?: boolean;
  readonly employeeNumber?: string;
  readonly employeeName?: string;
}

const DAY = 86_400_000;

const optional = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

export class Store {
  private readonly db: DatabaseSync;

  public constructor(dataDir: string, file = 'connector.db') {
    this.db = new DatabaseSync(file === ':memory:' ? file : join(dataDir, file));
    this.db.exec(`
      pragma journal_mode = wal;
      create table if not exists queue (
        ref text primary key, number text not null, at text not null, at_ms integer not null,
        direction text not null, device text, name text, queued_ms integer not null,
        attempts integer not null default 0, last_result text);
      create table if not exists done (ref text primary key, result text not null,
        done_ms integer not null);
      create table if not exists log (id integer primary key autoincrement, at_ms integer not null,
        kind text not null, key text not null, params text not null);
      create table if not exists users (number text primary key, name text, matched integer not null,
        employee_number text, employee_name text);
      create table if not exists state (k text primary key, v text not null);
      create index if not exists log_at on log (at_ms);
    `);
  }

  public close(): void {
    this.db.close();
  }

  // --- state ------------------------------------------------------------------------------------

  public get(key: string): string | undefined {
    const row = this.db.prepare('select v from state where k = ?').get(key) as
      { v: string } | undefined;
    return row?.v;
  }

  public set(key: string, value: string): void {
    this.db
      .prepare(
        'insert into state (k, v) values (?, ?) on conflict (k) do update set v = excluded.v',
      )
      .run(key, value);
  }

  // --- queue ------------------------------------------------------------------------------------

  /** Adds readings not already queued or answered. Answers how many were new. */
  public enqueue(readings: readonly Reading[], nowMs: number): number {
    const known = this.db.prepare(
      'select 1 from queue where ref = ? union all select 1 from done where ref = ?',
    );
    const insert = this.db.prepare(
      `insert into queue (ref, number, at, at_ms, direction, device, name, queued_ms)
       values (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    let added = 0;
    this.db.exec('begin');
    try {
      for (const r of readings) {
        if (known.get(r.ref, r.ref) !== undefined) continue;
        insert.run(
          r.ref,
          r.number,
          r.at,
          r.atMs,
          r.direction,
          r.device ?? null,
          r.name ?? null,
          nowMs,
        );
        added += 1;
      }
      this.db.exec('commit');
    } catch (error) {
      this.db.exec('rollback');
      throw error;
    }
    return added;
  }

  /** The oldest waiting readings after a point (time, then reference), oldest first. */
  public waiting(limit: number, after?: { atMs: number; ref: string }): readonly Queued[] {
    const rows = (
      after === undefined
        ? this.db.prepare('select * from queue order by at_ms, ref limit ?').all(limit)
        : this.db
            .prepare(
              'select * from queue where at_ms > ? or (at_ms = ? and ref > ?) order by at_ms, ref limit ?',
            )
            .all(after.atMs, after.atMs, after.ref, limit)
    ) as Record<string, unknown>[];
    return rows.map((row) => ({
      ref: String(row['ref']),
      number: String(row['number']),
      at: String(row['at']),
      atMs: Number(row['at_ms']),
      direction: String(row['direction']),
      ...(optional(row['device']) === undefined ? {} : { device: String(row['device']) }),
      ...(optional(row['name']) === undefined ? {} : { name: String(row['name']) }),
      queuedMs: Number(row['queued_ms']),
      attempts: Number(row['attempts']),
      ...(optional(row['last_result']) === undefined
        ? {}
        : { lastResult: String(row['last_result']) }),
    }));
  }

  public countWaiting(): number {
    return Number((this.db.prepare('select count(*) as n from queue').get() as { n: number }).n);
  }

  /** A reading Work answered for good: off the queue, remembered as done. */
  public finish(ref: string, result: string, nowMs: number): void {
    this.db.prepare('delete from queue where ref = ?').run(ref);
    this.db
      .prepare(
        `insert into done (ref, result, done_ms) values (?, ?, ?)
         on conflict (ref) do update set result = excluded.result, done_ms = excluded.done_ms`,
      )
      .run(ref, result, nowMs);
  }

  /** A reading that stays queued (no match yet, or no answer), with what happened this time. */
  public keep(ref: string, result: string): void {
    this.db
      .prepare('update queue set attempts = attempts + 1, last_result = ? where ref = ?')
      .run(result, ref);
  }

  /** Drops what waited too long, and forgets old answers. Answers how many waiting were dropped. */
  public expire(nowMs: number, keepDays: number): number {
    const dropped = this.db
      .prepare('delete from queue where queued_ms < ?')
      .run(nowMs - keepDays * DAY).changes;
    this.db.prepare('delete from done where done_ms < ?').run(nowMs - 62 * DAY);
    this.db.prepare('delete from log where at_ms < ?').run(nowMs - 90 * DAY);
    return Number(dropped);
  }

  // --- log --------------------------------------------------------------------------------------

  public log(entry: LogEntry): void {
    this.db
      .prepare('insert into log (at_ms, kind, key, params) values (?, ?, ?, ?)')
      .run(entry.atMs, entry.kind, entry.key, JSON.stringify(entry.params));
  }

  public logs(kind: LogKind | undefined, limit: number): readonly LogEntry[] {
    const rows = (
      kind === undefined
        ? this.db.prepare('select * from log order by id desc limit ?').all(limit)
        : this.db
            .prepare('select * from log where kind = ? order by id desc limit ?')
            .all(kind, limit)
    ) as Record<string, unknown>[];
    return rows.map((row) => ({
      atMs: Number(row['at_ms']),
      kind: String(row['kind']) as LogKind,
      key: String(row['key']),
      params: JSON.parse(String(row['params'])) as Record<string, string | number>,
    }));
  }

  // --- users ------------------------------------------------------------------------------------

  public saveUsers(users: readonly DeviceUser[]): void {
    this.db.exec('begin');
    try {
      this.db.exec('delete from users');
      const insert = this.db.prepare(
        'insert or replace into users (number, name, matched, employee_number, employee_name) values (?, ?, ?, ?, ?)',
      );
      for (const u of users) {
        insert.run(
          u.number,
          u.name ?? null,
          u.matched ? 1 : u.ignored === true ? 2 : 0,
          u.employeeNumber ?? null,
          u.employeeName ?? null,
        );
      }
      this.db.exec('commit');
    } catch (error) {
      this.db.exec('rollback');
      throw error;
    }
  }

  public users(): readonly DeviceUser[] {
    const rows = this.db.prepare('select * from users order by matched, number').all() as Record<
      string,
      unknown
    >[];
    return rows.map((row) => ({
      number: String(row['number']),
      ...(optional(row['name']) === undefined ? {} : { name: String(row['name']) }),
      matched: Number(row['matched']) === 1,
      ...(Number(row['matched']) === 2 ? { ignored: true } : {}),
      ...(optional(row['employee_number']) === undefined
        ? {}
        : { employeeNumber: String(row['employee_number']) }),
      ...(optional(row['employee_name']) === undefined
        ? {}
        : { employeeName: String(row['employee_name']) }),
    }));
  }
}
