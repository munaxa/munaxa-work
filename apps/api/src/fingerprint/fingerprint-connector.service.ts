import { randomUUID } from 'node:crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AttendancePermissions,
  type EventRecorded,
  type RecordEventCommand,
} from '@work/attendance';
import {
  runInContext,
  runWithServiceGrant,
  type Dispatcher,
  type MachineContext,
  type UnitOfWork,
} from '@work/kernel';

import { DISPATCHER } from '../identity/identity.tokens.js';
import { LicensingGate } from '../licensing/licensing.gate.js';
import { UNIT_OF_WORK } from '../persistence/database.module.js';

import { parseKey, secretMatches } from './connector-key.js';
import {
  clearUnmatched,
  eventsAround,
  ignoredNumbers,
  markSeen,
  noteUnmatched,
  usableKey,
} from './fingerprint-store.js';
import { employeesFor, employmentsForNumber, ownNumbersOn } from './device-number-store.js';
import { DIRECTION_LOOKBACK_SECONDS, MERGE_WINDOW_SECONDS, decidePunch } from './punch-rules.js';
import {
  nameMap,
  reasonOf,
  summarise,
  type ConnectorCaller,
  type IncomingPunch,
  type NumberAnswer,
  type PunchAnswer,
} from './connector-answers.js';

/**
 * The Work side of the fingerprint connector (owner approved the design, 15 Dec 2026).
 *
 * The connector on the customer's computer presents its connection key; everything after that runs
 * as that key, in that company only, as a *machine* (`apikey:<keyId>`), never as a person. It may
 * do exactly one thing a person's role would be asked for — record a time event — through
 * Attendance's own command, which keeps the deduplication, the zone, the date of an overnight
 * shift and the open day exactly as for every other punch. Attendance records it as `device`
 * (shown as Fingerprint), with the reader's own time: a registered, keyed reader is trusted for
 * when the finger was read, and an upload of stored readings says so (`capturedOffline`).
 * Phones still have no offline punching (owner rule, 10 Dec 2026); that is the app's path, not this.
 */

/** What the connector's machine may do, all of it, named up front (ADR-0077's rule for grants). */
const GRANT = {
  module: 'attendance',
  operation: 'attendance.fingerprint-connector',
  permits: [AttendancePermissions.eventRecord, 'employment.employment.read'],
  reason: 'recording punches a keyed fingerprint reader sent, for the employment they match',
} as const;

const RECORD = {
  kind: 'command',
  name: 'attendance.record-event',
  permission: AttendancePermissions.eventRecord,
} as const;

const machineFor = (caller: ConnectorCaller): MachineContext => ({
  machine: true,
  tenantId: caller.tenantId,
  executionIdentity: `apikey:${caller.keyId}`,
  correlationId: `fingerprint-connector:${randomUUID()}`,
});

@Injectable()
export class FingerprintConnectorService {
  private readonly logger = new Logger('FingerprintConnector');

  public constructor(
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(DISPATCHER) private readonly dispatcher: Dispatcher,
    @Inject(LicensingGate) private readonly licensing: Pick<LicensingGate, 'admit'>,
  ) {}

  /** The clock; replaced in tests. */
  public now: () => Date = () => new Date();

  /**
   * Who is calling, or undefined. A malformed key, a key of no company, a revoked key and a wrong
   * secret are the same answer, and none of them reaches anything else.
   */
  public async authenticate(presented: unknown): Promise<ConnectorCaller | undefined> {
    const parsed = parseKey(presented);
    if (parsed === undefined) return undefined;
    const probe: ConnectorCaller = { tenantId: parsed.tenantId, keyId: parsed.keyId, site: '' };
    const row = await runInContext(machineFor(probe), () =>
      this.unitOfWork.execute((transaction) => usableKey(transaction, parsed.keyId)),
    );
    if (row === undefined || !secretMatches(parsed.secret, row.secret_digest)) return undefined;
    return { ...probe, site: row.name, keyMadeAt: row.created_at.toISOString() };
  }

  /** The connector says it is alive: its version and counts. Answers the site it belongs to. */
  public async hello(
    caller: ConnectorCaller,
    seen: { readonly version: string; readonly summary: Readonly<Record<string, number>> },
  ): Promise<{ readonly site: string; readonly keyMadeAt?: string; readonly serverTime: string }> {
    await runInContext(machineFor(caller), () =>
      this.unitOfWork.execute((transaction) =>
        markSeen(transaction, caller.keyId, seen, this.now()),
      ),
    );
    return {
      site: caller.site,
      ...(caller.keyMadeAt === undefined ? {} : { keyMadeAt: caller.keyMadeAt }),
      serverTime: this.now().toISOString(),
    };
  }

  /** Which device numbers match an employee (the connector's Employees check). */
  public async numbers(
    caller: ConnectorCaller,
    numbers: readonly { readonly number: string; readonly nameOnDevice?: string }[],
  ): Promise<readonly NumberAnswer[]> {
    return runInContext(machineFor(caller), async () => {
      await this.licensing.admit(RECORD);
      return this.unitOfWork.execute(async (transaction) => {
        const own = await ownNumbersOn(transaction);
        const matches = new Map<string, string>();
        for (const { number } of numbers) {
          const [first] = await employmentsForNumber(transaction, number, own);
          if (first !== undefined) matches.set(number, first);
        }
        const people = new Map(
          (await employeesFor(transaction, [...matches.values()])).map((row) => [row.id, row]),
        );
        const actor = `apikey:${caller.keyId}`;
        for (const { number, nameOnDevice } of numbers) {
          if (matches.has(number)) continue;
          await noteUnmatched(
            transaction,
            caller.keyId,
            { deviceNumber: number, nameOnDevice, punches: undefined },
            actor,
            this.now(),
          );
        }
        await clearUnmatched(transaction, caller.keyId, [...matches.keys()]);
        const ignored = await ignoredNumbers(
          transaction,
          caller.keyId,
          numbers.map(({ number }) => number).filter((number) => !matches.has(number)),
        );
        return numbers.map(({ number }): NumberAnswer => {
          const person = people.get(matches.get(number) ?? '');
          if (person === undefined) {
            return ignored.has(number)
              ? { number, matched: false, ignored: true }
              : { number, matched: false };
          }
          const name = nameMap(person.legal_name);
          return {
            number,
            matched: true,
            employeeNumber: person.employment_number,
            ...(name === undefined ? {} : { name }),
          };
        });
      });
    });
  }

  /** Records a batch of readings, oldest first, and answers each by its reference. */
  public async punches(
    caller: ConnectorCaller,
    punches: readonly IncomingPunch[],
  ): Promise<readonly PunchAnswer[]> {
    return runInContext(machineFor(caller), async () => {
      await this.licensing.admit(RECORD);
      return runWithServiceGrant(GRANT, async () => {
        const ordered = [...punches].sort((a, b) => a.at.getTime() - b.at.getTime());
        const { matched, ignored } = await this.match(caller, ordered);
        const answers = new Map<string, PunchAnswer>();
        for (const punch of ordered) {
          const employmentId = matched.get(punch.number);
          answers.set(
            punch.ref,
            employmentId !== undefined
              ? await this.one(caller, employmentId, punch)
              : { ref: punch.ref, result: ignored.has(punch.number) ? 'ignored' : 'unmatched' },
          );
        }
        const counted = summarise([...answers.values()]);
        this.logger.log({ outcome: 'punches', keyId: caller.keyId, ...counted }, 'fingerprint');
        return punches.map(
          (punch) => answers.get(punch.ref) ?? { ref: punch.ref, result: 'refused' as const },
        );
      });
    });
  }

  /**
   * Matches each number once per batch, and keeps HR's list of numbers that match nobody. A number
   * that matches an employee is recorded even if HR once ignored it: matching always wins.
   */
  private async match(
    caller: ConnectorCaller,
    punches: readonly IncomingPunch[],
  ): Promise<{ matched: ReadonlyMap<string, string>; ignored: ReadonlySet<string> }> {
    return this.unitOfWork.execute(async (transaction) => {
      const own = await ownNumbersOn(transaction);
      const matched = new Map<string, string>();
      const missing = new Map<string, { count: number; name: string | undefined }>();
      for (const punch of punches) {
        if (matched.has(punch.number) || missing.has(punch.number)) {
          const waiting = missing.get(punch.number);
          if (waiting !== undefined) waiting.count += 1;
          continue;
        }
        const [first] = await employmentsForNumber(transaction, punch.number, own);
        if (first === undefined) missing.set(punch.number, { count: 1, name: punch.nameOnDevice });
        else matched.set(punch.number, first);
      }
      const actor = `apikey:${caller.keyId}`;
      for (const [deviceNumber, waiting] of missing) {
        await noteUnmatched(
          transaction,
          caller.keyId,
          { deviceNumber, nameOnDevice: waiting.name, punches: waiting.count },
          actor,
          this.now(),
        );
      }
      await clearUnmatched(transaction, caller.keyId, [...matched.keys()]);
      const ignored = await ignoredNumbers(transaction, caller.keyId, [...missing.keys()]);
      return { matched, ignored };
    });
  }

  private async one(
    caller: ConnectorCaller,
    employmentId: string,
    punch: IncomingPunch,
  ): Promise<PunchAnswer> {
    const nearby = await this.unitOfWork.execute((transaction) =>
      eventsAround(
        transaction,
        employmentId,
        punch.at,
        DIRECTION_LOOKBACK_SECONDS,
        MERGE_WINDOW_SECONDS,
      ),
    );
    const decision = decidePunch(punch, nearby);
    if (decision.outcome !== 'record') return { ref: punch.ref, result: decision.outcome };

    const command: RecordEventCommand = {
      commandName: 'attendance.record-event',
      employmentId,
      kind: decision.kind,
      source: 'device',
      reportedAt: punch.at,
      capturedOffline: true,
      keyedDevice: true,
      ...(punch.device === undefined ? {} : { deviceReference: punch.device }),
      metadata: { connector: caller.keyId, site: caller.site.slice(0, 120) },
    };
    const recorded = await this.dispatcher.send<EventRecorded>(command);
    if (recorded.ok) {
      return { ref: punch.ref, result: recorded.value.alreadyRecorded ? 'already' : 'recorded' };
    }
    return {
      ref: punch.ref,
      result: 'refused',
      reason: reasonOf(recorded.error),
    };
  }
}
