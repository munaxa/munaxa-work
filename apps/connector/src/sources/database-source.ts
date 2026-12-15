import mssql from 'mssql';
import mysql from 'mysql2/promise';
import pg from 'pg';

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
import {
  latestStatement,
  ownQuery,
  readStatement,
  usersStatement,
  type Statement,
} from './sql-text.js';

/**
 * SQL Server, MySQL and PostgreSQL. Each call opens a connection, starts a transaction, reads, and
 * **always rolls back**: even a statement that somehow wrote would leave nothing behind. A read-only
 * database user is still what the guide asks for.
 *
 * Times: SQL Server and MySQL hand over the stored wall-clock time; PostgreSQL runs in the device
 * zone, so a `timestamp` comes back as wall-clock text and a `timestamptz` as an instant.
 */

type Row = Record<string, unknown>;

interface Runner {
  run(statement: Statement): Promise<readonly Row[]>;
  end(): Promise<void>;
}

const rowOf = (row: Row): RawReading => ({
  number: row['user_number'],
  time: row['punch_time'],
  direction: row['in_out'],
  device: row['device'],
  name: row['user_name'],
});

const SQL_TIMEOUT_MS = 60_000;

const sqlServer = async (s: DatabaseSettings, password: string): Promise<Runner> => {
  const [host, instance] = s.server.split('\\');
  const pool = await new mssql.ConnectionPool({
    server: host ?? s.server,
    ...(s.port.trim() === '' ? {} : { port: Number(s.port) }),
    database: s.database,
    user: s.user,
    password,
    requestTimeout: SQL_TIMEOUT_MS,
    connectionTimeout: 15_000,
    pool: { max: 1, min: 0 },
    options: {
      encrypt: s.encrypt,
      trustServerCertificate: s.trustServerCertificate,
      useUTC: true,
      ...(instance === undefined || s.port.trim() !== '' ? {} : { instanceName: instance }),
      cryptoCredentialsDetails: { minVersion: s.minTls },
    },
  }).connect();
  const transaction = new mssql.Transaction(pool);
  await transaction.begin(mssql.ISOLATION_LEVEL.READ_COMMITTED);
  return {
    run: async (statement) => {
      const request = new mssql.Request(transaction);
      statement.values.forEach((value, index) => {
        request.input(`p${String(index + 1)}`, mssql.NVarChar(40), value);
      });
      return (await request.query<Row>(statement.text)).recordset;
    },
    end: async () => {
      await transaction.rollback().catch(() => undefined);
      await pool.close();
    },
  };
};

const mySql = async (s: DatabaseSettings, password: string): Promise<Runner> => {
  const connection = await mysql.createConnection({
    host: s.server,
    ...(s.port.trim() === '' ? {} : { port: Number(s.port) }),
    database: s.database,
    user: s.user,
    password,
    dateStrings: true,
    connectTimeout: 15_000,
    ...(s.encrypt
      ? { ssl: { rejectUnauthorized: !s.trustServerCertificate, minVersion: s.minTls } }
      : {}),
  });
  await connection.query('START TRANSACTION READ ONLY');
  return {
    run: async (statement) => {
      const [rows] = await connection.query({ sql: statement.text, timeout: SQL_TIMEOUT_MS }, [
        ...statement.values,
      ]);
      return rows as Row[];
    },
    end: async () => {
      await connection.query('ROLLBACK').catch(() => undefined);
      await connection.end();
    },
  };
};

const postgres = async (s: DatabaseSettings, password: string, zone: string): Promise<Runner> => {
  const client = new pg.Client({
    host: s.server,
    ...(s.port.trim() === '' ? {} : { port: Number(s.port) }),
    database: s.database,
    user: s.user,
    password,
    connectionTimeoutMillis: 15_000,
    statement_timeout: SQL_TIMEOUT_MS,
    ...(s.encrypt
      ? { ssl: { rejectUnauthorized: !s.trustServerCertificate, minVersion: s.minTls } }
      : {}),
    types: {
      getTypeParser: (oid: number, format?: 'text' | 'binary') =>
        // `timestamp` (1114) stays text: a wall-clock time, read in the device zone.
        oid === 1114 ? (value: string) => value : pg.types.getTypeParser(oid, format ?? 'text'),
    } as typeof pg.types,
  });
  await client.connect();
  await client.query('BEGIN READ ONLY');
  await client.query(`SELECT set_config('TimeZone', $1, true)`, [zone]);
  return {
    run: async (statement) => (await client.query<Row>(statement.text, [...statement.values])).rows,
    end: async () => {
      await client.query('ROLLBACK').catch(() => undefined);
      await client.end();
    },
  };
};

/**
 * Refuses a login that could change data (review M-2): everything is rolled back, but a powerful
 * login could still reach linked servers, files or other databases. The guide asks for a user
 * that can only read; this makes that a rule.
 */
const tooPowerful = async (
  engine: DatabaseSettings['engine'],
  runner: Runner,
): Promise<boolean> => {
  if (engine === 'sqlserver') {
    const [row] = await runner.run({
      text: `SELECT IS_SRVROLEMEMBER('sysadmin') AS a, IS_MEMBER('db_owner') AS b,
                    IS_MEMBER('db_datawriter') AS c, IS_MEMBER('db_ddladmin') AS d,
                    HAS_PERMS_BY_NAME(NULL, NULL, 'CONTROL SERVER') AS e`,
      values: [],
    });
    return ['a', 'b', 'c', 'd', 'e'].some((k) => Number(row?.[k] ?? 0) === 1);
  }
  if (engine === 'postgres') {
    const [row] = await runner.run({
      text: `SELECT (rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls) AS a
               FROM pg_roles WHERE rolname = current_user`,
      values: [],
    });
    return row?.['a'] === true;
  }
  const grants = await runner.run({ text: 'SHOW GRANTS', values: [] });
  return grants.some((row) =>
    Object.values(row).some((grant) =>
      /\b(ALL PRIVILEGES|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|SUPER|FILE|PROCESS|SHUTDOWN|GRANT OPTION|EXECUTE)\b/i.test(
        String(grant),
      ),
    ),
  );
};

const ISO_WALL = (instant: Date, zone: string): string =>
  `${wallText(instant, zone).replace(' ', 'T')}:00`;

export class DatabaseSource implements Source {
  public readonly wallClockDates: boolean;

  public constructor(
    private readonly settings: DatabaseSettings,
    private readonly password: string,
    private readonly zone: string,
  ) {
    this.wallClockDates = settings.engine === 'sqlserver';
  }

  private async open(): Promise<Runner> {
    const s = this.settings;
    if (s.server.trim() === '' || s.database.trim() === '')
      throw new SourceError('database.missing');
    try {
      if (s.engine === 'sqlserver') return await sqlServer(s, this.password);
      if (s.engine === 'mysql') return await mySql(s, this.password);
      return await postgres(s, this.password, this.zone);
    } catch (error) {
      throw new SourceError(
        'database.cannotConnect',
        error instanceof Error ? error.message : undefined,
      );
    }
  }

  private async withRunner<T>(work: (runner: Runner) => Promise<T>): Promise<T> {
    const runner = await this.open();
    try {
      if (await tooPowerful(this.settings.engine, runner)) {
        throw new SourceError('database.tooPowerful');
      }
      return await work(runner);
    } catch (error) {
      if (error instanceof SourceError) throw error;
      throw new SourceError(
        'database.queryFailed',
        error instanceof Error ? error.message : undefined,
      );
    } finally {
      await runner.end().catch(() => undefined);
    }
  }

  private statement(from: Date, until: Date): Statement {
    const s = this.settings;
    if (s.mode === 'query') return ownQuery(s.engine, s.query, ISO_WALL(from, this.zone));
    return readStatement(
      s.engine,
      s.mode,
      s.preset,
      s.table,
      s.columns,
      ISO_WALL(from, this.zone),
      ISO_WALL(until, this.zone),
      MAX_ROWS,
    );
  }

  public async read(from: Date, until: Date): Promise<readonly RawReading[]> {
    return this.withRunner(async (runner) => {
      const rows = await runner.run(this.statement(from, until));
      return rows.slice(0, MAX_ROWS).map(rowOf);
    });
  }

  public async users(): Promise<readonly DeviceUserRow[]> {
    const s = this.settings;
    if (s.mode === 'query') {
      const since = new Date(Date.now() - 30 * 86_400_000);
      const seen = new Map<string, unknown>();
      for (const row of await this.read(since, new Date())) {
        seen.set(String(row.number), row.name);
      }
      return [...seen].map(([number, name]) => ({ number, name }));
    }
    const mode = s.mode;
    return this.withRunner(async (runner) => {
      const rows = await runner.run({
        text: usersStatement(s.engine, mode, s.preset, s.table, s.columns),
        values: [],
      });
      return rows
        .slice(0, MAX_ROWS)
        .map((row) => ({ number: row['user_number'], name: row['user_name'] }));
    });
  }

  public async test(): Promise<SourceTest> {
    const s = this.settings;
    if (s.mode === 'query') {
      const rows = await this.read(new Date(Date.now() - 2 * 86_400_000), new Date());
      return { count: rows.length, latest: rows.slice(-3).reverse() };
    }
    const mode = s.mode;
    return this.withRunner(async (runner) => {
      const text = latestStatement(s.engine, mode, s.preset, s.table, s.columns);
      const counted = await runner.run({ text: text.count, values: [] });
      const latest = await runner.run({ text: text.latest, values: [] });
      return { count: Number(counted[0]?.['n'] ?? 0), latest: latest.map(rowOf) };
    });
  }

  public async close(): Promise<void> {
    // Nothing stays open between calls.
  }
}
