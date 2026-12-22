import { randomUUID } from 'node:crypto';

import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { actorSubjectOf, currentContext, isSystemContext, type UnitOfWork } from '@work/kernel';

import { PlatformPermissionChecker } from '../identity/permission-checker.js';
import { UNIT_OF_WORK } from '../persistence/database.module.js';

import { newKey } from './connector-key.js';
import {
  clearOwnNumber,
  employmentExists,
  numberTakenByAnother,
  ownNumbers,
  ownNumbersOn,
  setOwnNumber,
  setOwnNumbers,
} from './device-number-store.js';
import {
  countUsableKeys,
  insertKey,
  listKeys,
  listUnmatched,
  revokeKey,
  setIgnored,
  workSiteExists,
  type KeyRow,
} from './fingerprint-store.js';

/**
 * Attendance > Fingerprint devices, the admin side (owner approved the design, 15 Dec 2026):
 * connection keys per site, the connectors' status, the numbers that matched nobody, and the
 * device number rule. Everything needs `attendance.policy.manage`, the permission that already sets
 * up where and how people clock in (work sites); a key lets a computer record punches for anybody in
 * the company, which is the same trust.
 */

export const MANAGE = 'attendance.policy.manage';
/** Enough for every site of a large company, and a stop to a script making keys in a loop. */
export const MAX_KEYS = 50;

export interface ConnectorKeyView {
  readonly id: string;
  readonly name: string;
  readonly workSiteId?: string;
  /** The key's last four characters, to recognise it by. */
  readonly hint: string;
  readonly createdAt: string;
  readonly createdBy: string;
  readonly revokedAt?: string;
  readonly lastSeenAt?: string;
  readonly lastSeenVersion?: string;
  readonly summary: Readonly<Record<string, number>>;
}

export interface FingerprintView {
  readonly ownNumbers: boolean;
  readonly keys: readonly ConnectorKeyView[];
  readonly unmatched: readonly {
    readonly id: string;
    readonly keyId: string;
    readonly number: string;
    readonly nameOnDevice?: string;
    readonly firstSeenAt: string;
    readonly lastSeenAt: string;
    readonly punches: number;
    /** HR chose to ignore this number (not an employee); its punches are dropped. */
    readonly ignoredAt?: string;
  }[];
  /** Own numbers only. Everybody else's device number is their employee number's digits. */
  readonly numbers: readonly { readonly employmentId: string; readonly deviceNumber: string }[];
}

const counts = (value: Record<string, unknown> | null): Record<string, number> =>
  Object.fromEntries(
    Object.entries(value ?? {}).filter((entry): entry is [string, number] =>
      Number.isSafeInteger(entry[1]),
    ),
  );

const keyView = (row: KeyRow): ConnectorKeyView => ({
  id: row.id,
  name: row.name,
  ...(row.work_site_id === null ? {} : { workSiteId: row.work_site_id }),
  hint: row.key_hint,
  createdAt: row.created_at.toISOString(),
  createdBy: row.created_by,
  ...(row.revoked_at === null ? {} : { revokedAt: row.revoked_at.toISOString() }),
  ...(row.last_seen_at === null ? {} : { lastSeenAt: row.last_seen_at.toISOString() }),
  ...(row.last_seen_version === null ? {} : { lastSeenVersion: row.last_seen_version }),
  summary: counts(row.last_seen_summary),
});

const actor = (): string => {
  const context = currentContext();
  if (context === undefined || isSystemContext(context)) throw new ForbiddenException();
  return actorSubjectOf(context);
};

@Injectable()
export class FingerprintAdminService {
  private readonly checker = new PlatformPermissionChecker();

  public constructor(@Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork) {}

  /** The clock; replaced in tests. */
  public now: () => Date = () => new Date();

  private async allowed(): Promise<void> {
    if (!(await this.checker.holds(MANAGE))) {
      throw new ForbiddenException(`Requires ${MANAGE}.`);
    }
  }

  public async view(): Promise<FingerprintView> {
    await this.allowed();
    return this.unitOfWork.execute(async (transaction) => {
      const [own, keys, unmatched, numbers] = [
        await ownNumbersOn(transaction),
        await listKeys(transaction),
        await listUnmatched(transaction),
        await ownNumbers(transaction),
      ];
      return {
        ownNumbers: own,
        keys: keys.map(keyView),
        unmatched: unmatched.map((row) => ({
          id: row.id,
          keyId: row.connector_key_id,
          number: row.device_number,
          ...(row.name_on_device === null ? {} : { nameOnDevice: row.name_on_device }),
          firstSeenAt: row.first_seen_at.toISOString(),
          lastSeenAt: row.last_seen_at.toISOString(),
          punches: row.punches,
          ...(row.ignored_at === null ? {} : { ignoredAt: row.ignored_at.toISOString() }),
        })),
        numbers: own
          ? numbers.map((row) => ({
              employmentId: row.employment_id,
              deviceNumber: row.device_number,
            }))
          : [],
      };
    });
  }

  /** A new key. The answer is the only time the key is ever shown. */
  public async createKey(body: {
    readonly name: string;
    readonly workSiteId?: string;
  }): Promise<{ readonly id: string; readonly key: string; readonly hint: string }> {
    await this.allowed();
    const name = body.name.trim();
    if (name === '') throw new UnprocessableEntityException('A site name is needed.');
    const by = actor();
    return this.unitOfWork.execute(async (transaction) => {
      if ((await countUsableKeys(transaction)) >= MAX_KEYS) {
        throw new ConflictException({
          message: `At most ${String(MAX_KEYS)} keys. Revoke one that is no longer used.`,
          code: 'work.connector_key_limit',
        });
      }
      if (body.workSiteId !== undefined && !(await workSiteExists(transaction, body.workSiteId))) {
        throw new NotFoundException('No such work site.');
      }
      const id = randomUUID();
      const made = newKey(transaction.tenantId, id);
      await insertKey(
        transaction,
        { id, name, workSiteId: body.workSiteId, digest: made.digest, hint: made.hint },
        by,
        this.now(),
      );
      return { id, key: made.key, hint: made.hint };
    });
  }

  public async revokeKey(keyId: string): Promise<{ readonly id: string; readonly revoked: true }> {
    await this.allowed();
    const by = actor();
    const revoked = await this.unitOfWork.execute((transaction) =>
      revokeKey(transaction, keyId, by, this.now()),
    );
    if (!revoked) throw new NotFoundException('No such key, or it was already revoked.');
    return { id: keyId, revoked: true };
  }

  public async setOwnNumbers(on: boolean): Promise<{ readonly ownNumbers: boolean }> {
    await this.allowed();
    const by = actor();
    await this.unitOfWork.execute((transaction) => setOwnNumbers(transaction, on, by, this.now()));
    return { ownNumbers: on };
  }

  /**
   * A person's own device number. Only while the company uses own numbers (owner, 15 Dec 2026:
   * one number per employee by default), and never a number somebody else already answers to.
   */
  public async setNumber(
    employmentId: string,
    deviceNumber: string,
  ): Promise<{ readonly employmentId: string; readonly deviceNumber: string }> {
    await this.allowed();
    const by = actor();
    await this.unitOfWork.execute(async (transaction) => {
      if (!(await ownNumbersOn(transaction))) {
        throw new ConflictException({
          message: 'Turn on own device numbers first.',
          code: 'work.device_numbers_not_own',
        });
      }
      if (!(await employmentExists(transaction, employmentId))) {
        throw new NotFoundException('No such employment.');
      }
      if (await numberTakenByAnother(transaction, deviceNumber, employmentId)) {
        throw new ConflictException({
          message: 'Another employee already has this device number.',
          code: 'work.device_number_taken',
        });
      }
      await setOwnNumber(transaction, employmentId, deviceNumber, by, this.now());
    });
    return { employmentId, deviceNumber };
  }

  /**
   * Ignores a number on the list (owner, 22 Dec 2026: a device also holds people who are not
   * employees, such as a third party's staff), or stops ignoring it. While ignored, its punches are
   * answered `ignored` and the connector drops them; a number that matches an employee later is
   * that employee's again.
   */
  public async ignoreNumber(
    id: string,
    ignore: boolean,
  ): Promise<{ readonly id: string; readonly ignored: boolean }> {
    await this.allowed();
    const by = actor();
    const found = await this.unitOfWork.execute((transaction) =>
      setIgnored(transaction, id, ignore, by, this.now()),
    );
    if (!found) throw new NotFoundException('No such number on the list.');
    return { id, ignored: ignore };
  }

  /** Back to the employee number's digits. */
  public async clearNumber(employmentId: string): Promise<{ readonly employmentId: string }> {
    await this.allowed();
    const by = actor();
    await this.unitOfWork.execute((transaction) =>
      clearOwnNumber(transaction, employmentId, by, this.now()),
    );
    return { employmentId };
  }
}
