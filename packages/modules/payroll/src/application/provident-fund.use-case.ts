import {
  success,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
  type ValidationFailure,
} from '@work/kernel';

import type { ProvidentFundView, ProvidentMemberView } from '../contracts/provident-views.js';
import type { ProvidentFacts } from '../domain/payroll-snapshot.js';
import {
  isIsoDate,
  isProvidentFundBase,
  type ProvidentFundBase,
} from '../domain/payroll-vocabulary.js';
import type { ProvidentFundRecord, ProvidentMemberRecord } from './provident-fund-port.js';
import { conflicted, currentActor } from './payroll-context.js';
import { PayrollPermissions } from './payroll-permissions.js';
import type { PayrollDependencies } from './payroll-dependencies.js';

export type {
  ProvidentFundRecord,
  ProvidentFundStore,
  ProvidentMemberRecord,
} from './provident-fund-port.js';

/**
 * The company provident fund (ADR-0100; owner, 12 Dec 2026: "an admin can add it with a percentage
 * from employee and company"). Whoever prepares payroll (`payroll.manage`) sets the fund's terms
 * and adds or removes employees, behind the salary viewer rule like the rest of Payroll. Every save
 * is a new version, read with the version the caller saw, so two people never overwrite each other.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** At most 100% each, in basis points (1% = 100). */
const MAX_BASIS_POINTS = 10_000;
const MEMBERS_SHOWN = 1_000;

export interface RecordProvidentFund extends Command {
  readonly commandName: 'payroll.record-provident-fund';
  readonly employeeBasisPoints: number;
  readonly employerBasisPoints: number;
  readonly base: ProvidentFundBase;
  readonly effectiveFrom: string;
  readonly expectedVersion?: number;
}

export interface RecordProvidentMember extends Command {
  readonly commandName: 'payroll.record-provident-member';
  readonly employmentId: string;
  readonly joinedOn: string;
  readonly leftOn?: string;
  readonly expectedVersion?: number;
}

export interface ReadProvidentFund extends Query {
  readonly queryName: 'payroll.provident-fund';
}

const rate = (field: string, value: unknown): ValidationFailure | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_BASIS_POINTS
    ? undefined
    : { field, message: 'basis points from 0 to 10000' };

const version = (value: unknown): ValidationFailure | undefined =>
  value === undefined || (typeof value === 'number' && Number.isInteger(value) && value >= 0)
    ? undefined
    : { field: 'expectedVersion', message: 'the version you saw' };

const only = (failures: readonly (ValidationFailure | undefined)[]): ValidationFailure[] =>
  failures.filter((failure): failure is ValidationFailure => failure !== undefined);

const fundFailures = (command: RecordProvidentFund): ValidationFailure[] =>
  only([
    rate('employeeBasisPoints', command.employeeBasisPoints),
    rate('employerBasisPoints', command.employerBasisPoints),
    isProvidentFundBase(command.base)
      ? undefined
      : { field: 'base', message: 'basic or fixed_pay' },
    typeof command.effectiveFrom === 'string' && isIsoDate(command.effectiveFrom)
      ? undefined
      : { field: 'effectiveFrom', message: 'a date' },
    version(command.expectedVersion),
  ]);

const memberFailures = (command: RecordProvidentMember): ValidationFailure[] =>
  only([
    typeof command.employmentId === 'string' && UUID.test(command.employmentId)
      ? undefined
      : { field: 'employmentId', message: 'an employment id' },
    typeof command.joinedOn === 'string' && isIsoDate(command.joinedOn)
      ? undefined
      : { field: 'joinedOn', message: 'a date' },
    command.leftOn === undefined ||
    (typeof command.leftOn === 'string' &&
      isIsoDate(command.leftOn) &&
      typeof command.joinedOn === 'string' &&
      command.leftOn >= command.joinedOn)
      ? undefined
      : { field: 'leftOn', message: 'a date on or after the joining date' },
    version(command.expectedVersion),
  ]);

export const recordProvidentFundHandler = (
  dependencies: PayrollDependencies,
): CommandHandler<RecordProvidentFund, { readonly fundVersion: number }> => ({
  commandName: 'payroll.record-provident-fund',
  permission: PayrollPermissions.manage,
  validate: fundFailures,

  handle: (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const store = dependencies.stores.providentFunds;
      const latest = (await store.fundHistory(transaction))[0];
      if ((latest?.fundVersion ?? 0) !== (command.expectedVersion ?? 0)) {
        return conflicted<{ readonly fundVersion: number }>('concurrent_modification');
      }
      const record: ProvidentFundRecord = {
        fundVersion: (latest?.fundVersion ?? 0) + 1,
        employeeBasisPoints: command.employeeBasisPoints,
        employerBasisPoints: command.employerBasisPoints,
        base: command.base,
        effectiveFrom: command.effectiveFrom,
        recordedAt: dependencies.clock.now(),
        recordedBy: currentActor(),
      };
      if (!(await store.appendFund(transaction, record))) {
        return conflicted<{ readonly fundVersion: number }>('concurrent_modification');
      }
      return success({ fundVersion: record.fundVersion });
    }),
});

export const recordProvidentMemberHandler = (
  dependencies: PayrollDependencies,
): CommandHandler<RecordProvidentMember, { readonly memberVersion: number }> => ({
  commandName: 'payroll.record-provident-member',
  permission: PayrollPermissions.manage,
  validate: memberFailures,

  handle: (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const store = dependencies.stores.providentFunds;
      const current = (await store.membersFor(transaction, [command.employmentId])).get(
        command.employmentId,
      );
      if ((current?.memberVersion ?? 0) !== (command.expectedVersion ?? 0)) {
        return conflicted<{ readonly memberVersion: number }>('concurrent_modification');
      }
      const record: ProvidentMemberRecord = {
        employmentId: command.employmentId,
        memberVersion: (current?.memberVersion ?? 0) + 1,
        joinedOn: command.joinedOn,
        ...(command.leftOn === undefined ? {} : { leftOn: command.leftOn }),
        recordedAt: dependencies.clock.now(),
        recordedBy: currentActor(),
      };
      if (!(await store.appendMember(transaction, record))) {
        return conflicted<{ readonly memberVersion: number }>('concurrent_modification');
      }
      return success({ memberVersion: record.memberVersion });
    }),
});

const fundView = (record: ProvidentFundRecord): ProvidentFundView['terms'][number] => ({
  fundVersion: record.fundVersion,
  employeeBasisPoints: record.employeeBasisPoints,
  employerBasisPoints: record.employerBasisPoints,
  base: record.base,
  effectiveFrom: record.effectiveFrom,
  recordedAt: record.recordedAt.toISOString(),
  recordedBy: record.recordedBy,
});

const memberView = (record: ProvidentMemberRecord): ProvidentMemberView => ({
  employmentId: record.employmentId,
  memberVersion: record.memberVersion,
  joinedOn: record.joinedOn,
  ...(record.leftOn === undefined ? {} : { leftOn: record.leftOn }),
  recordedAt: record.recordedAt.toISOString(),
  recordedBy: record.recordedBy,
});

/** The fund's terms, newest first, and everybody who is or was in it. */
export const readProvidentFundHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ReadProvidentFund, ProvidentFundView> => ({
  queryName: 'payroll.provident-fund',
  permission: PayrollPermissions.manage,

  handle: () =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const store = dependencies.stores.providentFunds;
      const [terms, members] = await Promise.all([
        store.fundHistory(transaction),
        store.members(transaction, MEMBERS_SHOWN),
      ]);
      return success({ terms: terms.map(fundView), members: members.map(memberView) });
    }),
});

/**
 * The terms and membership a run uses for each employment: the latest membership, when it overlaps
 * the period, and the latest terms in force on the period's last day. A member with no terms in
 * force yet pays nothing into the fund. Joining or leaving during a month counts the whole month,
 * as a fund's monthly contribution usually does.
 */
export const providentFactsFor = (
  terms: readonly ProvidentFundRecord[],
  members: ReadonlyMap<string, ProvidentMemberRecord>,
  period: { readonly periodStart: string; readonly periodEnd: string },
): ReadonlyMap<string, ProvidentFacts> => {
  const inForce = terms
    .filter((record) => record.effectiveFrom <= period.periodEnd)
    .sort((a, b) => b.fundVersion - a.fundVersion)[0];
  const out = new Map<string, ProvidentFacts>();
  if (inForce === undefined) return out;
  for (const [employmentId, member] of members) {
    if (member.joinedOn > period.periodEnd) continue;
    if (member.leftOn !== undefined && member.leftOn < period.periodStart) continue;
    out.set(employmentId, {
      fundVersion: inForce.fundVersion,
      employeeBasisPoints: inForce.employeeBasisPoints,
      employerBasisPoints: inForce.employerBasisPoints,
      base: inForce.base,
      memberVersion: member.memberVersion,
      joinedOn: member.joinedOn,
      ...(member.leftOn === undefined ? {} : { leftOn: member.leftOn }),
    });
  }
  return out;
};
