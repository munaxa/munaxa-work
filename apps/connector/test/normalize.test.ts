import { describe, expect, it } from 'vitest';

import { directionOf, instantOf, normalise, numberOf } from '../src/normalize.js';
import { ownQuery } from '../src/sources/sql-text.js';
import { SourceError } from '../src/sources/source.js';
import { wallText, wallTextToInstant, withOffset } from '../src/time-zone.js';

describe('readings', () => {
  it('keeps the user number as the table holds it', () => {
    expect(numberOf(' 2023000004 ')).toBe('2023000004');
    expect(numberOf(2023000004)).toBe('2023000004');
    expect(numberOf('xxx222')).toBe('xxx222');
    expect(numberOf('EMP-1')).toBe('EMP-1');
    expect(numberOf('')).toBeUndefined();
    expect(numberOf('a b')).toBeUndefined();
    expect(numberOf('x'.repeat(33))).toBeUndefined();
  });

  it('reads ZKTeco and word directions', () => {
    expect(directionOf('I')).toBe('in');
    expect(directionOf('O')).toBe('out');
    expect(directionOf(0)).toBe('in');
    expect(directionOf('2')).toBe('break_start');
    expect(directionOf('خروج')).toBe('out');
    expect(directionOf('x')).toBe('unknown');
    expect(directionOf(undefined)).toBe('unknown');
  });

  it('reads a wall clock in the device zone, with its offset', () => {
    const at = instantOf('2026-12-15 09:13:00', 'Asia/Amman', true);
    expect(at?.toISOString()).toBe('2026-12-15T06:13:00.000Z');
    expect(withOffset(at!, 'Asia/Amman')).toBe('2026-12-15T09:13:00+03:00');
    // A Date from a driver carries the wall clock in its UTC fields.
    expect(instantOf(new Date('2026-12-15T09:13:00Z'), 'Asia/Amman', true)?.toISOString()).toBe(
      '2026-12-15T06:13:00.000Z',
    );
    // A Date from a source that knows the zone is already an instant.
    expect(instantOf(new Date('2026-12-15T06:13:00Z'), 'Asia/Amman', false)?.toISOString()).toBe(
      '2026-12-15T06:13:00.000Z',
    );
    expect(instantOf('2026-12-15T06:13:00Z', 'Asia/Amman', true)?.toISOString()).toBe(
      '2026-12-15T06:13:00.000Z',
    );
  });

  it('handles a zone with summer time', () => {
    const winter = wallTextToInstant('2026-01-10 08:00', 'Europe/Berlin');
    const summer = wallTextToInstant('2026-07-10 08:00', 'Europe/Berlin');
    expect(winter?.toISOString()).toBe('2026-01-10T07:00:00.000Z');
    expect(summer?.toISOString()).toBe('2026-07-10T06:00:00.000Z');
    expect(wallText(summer!, 'Europe/Berlin')).toBe('2026-07-10 08:00');
  });

  it('gives the same reference to a row read twice and skips rows it cannot read', () => {
    const rows = [
      { number: '2023000004', time: '2026-12-15 09:13:00', direction: 'I', device: 'Gate' },
      { number: '2023000004', time: '2026-12-15 09:13:00', direction: 'I', device: 'Gate' },
      { number: 'not a number', time: '2026-12-15 09:13:00' },
      { number: '7', time: 'not a time' },
    ];
    const { readings, skipped } = normalise(rows, 'Asia/Amman', true);
    expect(skipped).toBe(2);
    expect(readings).toHaveLength(2);
    expect(readings[0]?.ref).toBe(readings[1]?.ref);
    expect(readings[0]).toMatchObject({
      number: '2023000004',
      at: '2026-12-15T09:13:00+03:00',
      direction: 'in',
      device: 'Gate',
    });
  });
});

describe('own query', () => {
  it('takes one SELECT with @last_sent, as a parameter', () => {
    const q = 'SELECT a AS user_number, b AS punch_time FROM t WHERE b > @last_sent';
    expect(ownQuery('sqlserver', q, '2026-12-15T00:00:00')).toEqual({
      text: 'SELECT a AS user_number, b AS punch_time FROM t WHERE b > @p1',
      values: ['2026-12-15T00:00:00'],
    });
    expect(ownQuery('postgres', q, 'x').text).toContain('> $1');
    expect(ownQuery('mysql', `${q} OR c > @last_sent`, 'x').values).toEqual(['x', 'x']);
  });

  it('refuses anything that is not one plain SELECT', () => {
    const bad = [
      'DELETE FROM t WHERE b > @last_sent',
      'SELECT 1 WHERE b > @last_sent; DROP TABLE t',
      'SELECT * INTO copy FROM t WHERE b > @last_sent',
      'WITH x AS (SELECT 1) UPDATE t SET a = 1 WHERE b > @last_sent',
      'SELECT * FROM t',
      // Review M-2: side effects a rollback cannot undo.
      "SELECT * FROM OPENQUERY(linked, 'DELETE FROM t') WHERE b > @last_sent",
      "SELECT dblink_exec('host=x', 'DELETE FROM t') WHERE now() > @last_sent",
      "SELECT lo_export(1, '/tmp/x') WHERE now() > @last_sent",
      'SELECT pg_sleep(100) WHERE now() > @last_sent',
      "SELECT nextval('s') WHERE now() > @last_sent",
      "SELECT LOAD_FILE('/etc/passwd') WHERE NOW() > @last_sent",
      "SELECT 1 FROM t WHERE b > @last_sent AND xp_cmdshell('dir') = 1",
    ];
    for (const q of bad) expect(() => ownQuery('sqlserver', q, 'x'), q).toThrow(SourceError);
  });

  it('keeps an Access query inside its own file (review M-1)', () => {
    const outside = [
      "SELECT * FROM CHECKINOUT IN '\\\\host\\share\\x.mdb' WHERE CHECKTIME > @last_sent",
      'SELECT * FROM [;DATABASE=C:\\other.mdb].CHECKINOUT WHERE CHECKTIME > @last_sent',
    ];
    for (const q of outside) expect(() => ownQuery('access', q, 'x'), q).toThrow(SourceError);
    expect(() =>
      ownQuery('access', 'SELECT * FROM CHECKINOUT WHERE CHECKTIME > @last_sent', 'x'),
    ).not.toThrow();
  });

  it('does not mistake a word inside quotes for a command', () => {
    expect(() =>
      ownQuery('sqlserver', "SELECT 'update' AS in_out FROM t WHERE b > @last_sent", 'x'),
    ).not.toThrow();
  });
});
