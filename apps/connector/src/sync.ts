import type { Config } from './config.js';
import {
  BATCH,
  MunaxaClient,
  MunaxaError,
  NUMBERS_BATCH,
  punchWire,
  underBodyLimit,
  type Summary,
} from './munaxa-client.js';
import { normalise, numberOf } from './normalize.js';
import type { SecretBox } from './secret-box.js';
import { makeSource } from './sources/make-source.js';
import { MAX_ROWS, SourceError, type Source } from './sources/source.js';
import type { Reading, Store } from './store.js';
import { wallTextToInstant } from './time-zone.js';

/**
 * The worker. Every few minutes (the setting): read the punches from the source, put new ones in
 * the queue, send the queue to Munaxa, and say hello with the counts. It reads the last two days
 * again each time, because attendance software often downloads a device's punches late; a reading
 * read again has the same reference and is never sent twice.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** How far back each run reads again. */
export const OVERLAP_MS = 2 * DAY;
/** One read covers at most a week, so a long first run stays within the row limit. */
const WINDOW_MS = 7 * DAY;
/** At most this many batches per run; the rest go next time. */
const MAX_BATCHES = 40;

export interface RunResult {
  readonly read: number;
  readonly added: number;
  readonly skipped: number;
  readonly recorded: number;
  readonly merged: number;
  readonly already: number;
  readonly unmatched: number;
  readonly ignored: number;
  readonly refused: number;
  readonly problem?: string;
}

const EMPTY: RunResult = {
  read: 0,
  added: 0,
  skipped: 0,
  recorded: 0,
  merged: 0,
  already: 0,
  unmatched: 0,
  ignored: 0,
  refused: 0,
};

const errorKey = (error: unknown): string =>
  error instanceof SourceError || error instanceof MunaxaError ? error.key : 'sync.failed';

const todayKey = (nowMs: number): string => new Date(nowMs).toISOString().slice(0, 10);

export class Syncer {
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<RunResult> | undefined;

  public constructor(
    private readonly store: Store,
    private readonly config: () => Config,
    private readonly box: SecretBox,
    private readonly now: () => number = Date.now,
    /** Which source to read; tests hand in their own. */
    private readonly sourceFor: (config: Config, box: SecretBox) => Source = makeSource,
  ) {}

  public start(firstDelayMs = 10_000): void {
    this.stop();
    this.timer = setTimeout(() => {
      void this.runNow().finally(() => this.start(this.config().sync.everyMinutes * 60_000));
    }, firstDelayMs);
  }

  public stop(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  public isRunning(): boolean {
    return this.running !== undefined;
  }

  /** One run now; a run already going is joined rather than doubled. */
  public runNow(): Promise<RunResult> {
    this.running ??= this.run().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private client(config: Config): MunaxaClient {
    return new MunaxaClient(
      config.munaxa.address,
      this.box.open(config.munaxa.key),
      config.munaxa.useProxy ? config.munaxa.proxy : undefined,
    );
  }

  private async run(): Promise<RunResult> {
    const config = this.config();
    const nowMs = this.now();
    this.store.set('lastRunMs', String(nowMs));
    const dropped = this.store.expire(nowMs, config.sync.keepDays);
    if (dropped > 0) this.problem('sync.dropped', { count: dropped });
    if (config.sync.paused) {
      await this.hello(config).catch(() => undefined);
      return EMPTY;
    }
    let result: RunResult = EMPTY;
    try {
      const startMs = this.startFromMs(config);
      const readUntil = Number(this.store.get('readUntilMs') ?? '0');
      const fromMs = Math.max(startMs, readUntil - OVERLAP_MS);
      const read = await this.readInto(config, fromMs, nowMs + 5 * 60_000, startMs);
      this.store.set('readUntilMs', String(read.untilMs));
      result = { ...result, read: read.read, added: read.added, skipped: read.skipped };
      result = { ...result, ...(await this.send(config)) };
      await this.hello(config);
      this.store.set('lastOkMs', String(nowMs));
      this.store.set('lastProblem', '');
    } catch (error) {
      const key = errorKey(error);
      result = { ...result, problem: key };
      this.store.set('lastProblem', key);
      this.problem(key, { detail: error instanceof SourceError ? (error.detail ?? '') : '' });
      this.countToday('errors', 1);
    }
    this.store.log({
      atMs: nowMs,
      kind: 'sync',
      key: 'sync.done',
      params: {
        read: result.read,
        added: result.added,
        recorded: result.recorded,
        merged: result.merged,
        unmatched: result.unmatched,
        ignored: result.ignored,
        refused: result.refused,
        waiting: this.store.countWaiting(),
      },
    });
    return result;
  }

  private startFromMs(config: Config): number {
    return wallTextToInstant(`${config.sync.startFrom} 00:00`, config.sync.zone)?.getTime() ?? 0;
  }

  /** Reads [fromMs, untilMs) week by week into the queue; readings before `floorMs` are left out. */
  private async readInto(
    config: Config,
    fromMs: number,
    untilMs: number,
    floorMs: number,
  ): Promise<{ read: number; added: number; skipped: number; untilMs: number }> {
    const source = this.sourceFor(config, this.box);
    let read = 0;
    let added = 0;
    let skipped = 0;
    let reached = fromMs;
    try {
      for (let start = fromMs; start < untilMs; start += WINDOW_MS) {
        const end = Math.min(start + WINDOW_MS, untilMs);
        const rows = await source.read(new Date(start), new Date(end));
        if (rows.length >= MAX_ROWS) this.problem('sync.tooManyRows', { count: rows.length });
        const done = normalise(rows, config.sync.zone, source.wallClockDates);
        const kept: Reading[] = done.readings.filter((r) => r.atMs >= floorMs && r.atMs < end);
        read += rows.length;
        skipped += done.skipped;
        added += this.store.enqueue(kept, this.now());
        reached = end;
      }
    } finally {
      await source.close();
    }
    if (skipped > 0) this.problem('sync.skipped', { count: skipped });
    return { read, added, skipped, untilMs: reached };
  }

  private async send(config: Config): Promise<Partial<RunResult>> {
    const client = this.client(config);
    const counts = { recorded: 0, merged: 0, already: 0, unmatched: 0, ignored: 0, refused: 0 };
    let after: { atMs: number; ref: string } | undefined;
    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      const waiting = underBodyLimit(this.store.waiting(BATCH, after), punchWire);
      if (waiting.length === 0) break;
      const answers = new Map((await client.punches(waiting)).map((a) => [a.ref, a]));
      const nowMs = this.now();
      for (const reading of waiting) {
        const answer = answers.get(reading.ref);
        if (answer === undefined) {
          this.store.keep(reading.ref, 'no answer');
          continue;
        }
        // An answer this version does not know is kept, never dropped.
        if (!(answer.result in counts)) {
          this.store.keep(reading.ref, 'no answer');
          continue;
        }
        counts[answer.result] += 1;
        // `ignored` (HR: not an employee) is finished like a recorded punch: dropped from the queue.
        if (answer.result === 'unmatched') this.store.keep(reading.ref, 'unmatched');
        else this.store.finish(reading.ref, answer.result, nowMs);
        if (answer.result === 'refused') {
          this.problem('sync.refused', {
            number: reading.number,
            at: reading.at,
            reason: answer.reason ?? '',
          });
        }
      }
      const last = waiting.at(-1);
      if (last !== undefined) after = { atMs: last.atMs, ref: last.ref };
    }
    this.countToday('sent', counts.recorded + counts.merged);
    return counts;
  }

  private async hello(config: Config): Promise<void> {
    const hello = await this.client(config).hello(this.summary());
    this.store.set('site', hello.site);
    this.store.set('keyMadeAt', hello.keyMadeAt ?? '');
    this.store.set('lastHelloMs', String(this.now()));
  }

  public summary(): Summary {
    const day = todayKey(this.now());
    const unmatched = this.store
      .waiting(100_000)
      .filter((r) => r.lastResult === 'unmatched').length;
    return {
      sentToday: Number(this.store.get(`sent:${day}`) ?? '0'),
      waiting: this.store.countWaiting(),
      unmatched,
      errors: Number(this.store.get(`errors:${day}`) ?? '0'),
    };
  }

  private countToday(what: 'sent' | 'errors', add: number): void {
    const key = `${what}:${todayKey(this.now())}`;
    this.store.set(key, String(Number(this.store.get(key) ?? '0') + add));
  }

  private problem(key: string, params: Record<string, string | number>): void {
    this.store.log({ atMs: this.now(), kind: 'problem', key, params });
  }

  /** "Send old punches once": reads the days chosen, ignoring "Start from", then sends. */
  public async sendOld(fromDay: string, untilDay: string): Promise<RunResult> {
    const config = this.config();
    const fromMs = wallTextToInstant(`${fromDay} 00:00`, config.sync.zone)?.getTime();
    const untilMs = wallTextToInstant(`${untilDay} 00:00`, config.sync.zone)?.getTime();
    if (fromMs === undefined || untilMs === undefined || untilMs < fromMs) {
      throw new SourceError('sync.badDates');
    }
    const read = await this.readInto(config, fromMs, untilMs + DAY, fromMs);
    this.store.log({
      atMs: this.now(),
      kind: 'sync',
      key: 'sync.oldRead',
      params: { from: fromDay, until: untilDay, added: read.added },
    });
    await this.runNow();
    return { ...EMPTY, read: read.read, added: read.added, skipped: read.skipped };
  }

  /** The Employees check: every device user, and whether Munaxa knows the number. */
  public async checkEmployees(): Promise<number> {
    const config = this.config();
    const source = this.sourceFor(config, this.box);
    try {
      const seen = new Map<string, string | undefined>();
      for (const row of await source.users()) {
        const number = numberOf(row.number);
        if (number === undefined) continue;
        const name =
          typeof row.name === 'string' && row.name.trim() !== ''
            ? row.name.trim().slice(0, 120)
            : undefined;
        seen.set(number, name);
      }
      const users = [...seen].map(([number, name]) => ({
        number,
        ...(name === undefined ? {} : { name }),
      }));
      const client = this.client(config);
      const saved = [];
      for (let i = 0; i < users.length;) {
        const part = underBodyLimit(users.slice(i, i + NUMBERS_BATCH), (u) => u);
        i += part.length;
        const answers = new Map((await client.numbers(part)).map((a) => [a.number, a]));
        for (const user of part) {
          const answer = answers.get(user.number);
          const employeeName = answer?.name?.[config.language] ?? answer?.name?.['en'];
          saved.push({
            ...user,
            matched: answer?.matched === true,
            ...(answer?.matched !== true && answer?.ignored === true ? { ignored: true } : {}),
            ...(answer?.employeeNumber === undefined
              ? {}
              : { employeeNumber: answer.employeeNumber }),
            ...(employeeName === undefined ? {} : { employeeName }),
          });
        }
      }
      this.store.saveUsers(saved);
      this.store.set('usersCheckedMs', String(this.now()));
      return saved.length;
    } finally {
      await source.close();
    }
  }
}
