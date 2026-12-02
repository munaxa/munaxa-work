import {
  success,
  uuidV7,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
  type Result,
  type HandlerFailure,
} from '@work/kernel';

import {
  DEFAULT_CLAIM_STEPS,
  USUAL_CLAIM_TYPES,
  boundedText,
  checkedClaimSteps,
  claimRefusal,
  type BilingualName,
  type ClaimKind,
  type ClaimTypeState,
} from '../domain/leave-claim.js';
import type { ApprovalStep } from '../domain/leave-vocabulary.js';
import { conflicted, currentTenant, notFound, refusedBy } from './leave-context.js';
import { LeavePermissions } from './leave-permissions.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * The overtime and expense types a company offers its people (ADR-0087). HR names each, says who
 * approves it in order and whether a receipt or document is needed, and can switch it off; nothing
 * is deleted, because claims already made name their type.
 */

const DEFAULT_CURRENCY = 'JOD';
const CODE = /^[a-z0-9][a-z0-9-]{1,63}$/;
const CURRENCY = /^[A-Z]{3}$/;

export interface ClaimTypeView {
  readonly claimTypeId: string;
  readonly kind: ClaimKind;
  readonly code: string;
  readonly name: BilingualName;
  readonly approvalSteps: readonly ApprovalStep[];
  readonly attachmentRequired: boolean;
  readonly currency?: string;
  readonly active: boolean;
  readonly version: number;
}

export const claimTypeView = (state: ClaimTypeState): ClaimTypeView => ({
  claimTypeId: state.id,
  kind: state.kind,
  code: state.code,
  name: state.name,
  approvalSteps: state.approvalSteps,
  attachmentRequired: state.attachmentRequired,
  ...(state.currency === undefined ? {} : { currency: state.currency }),
  active: state.active,
  version: state.version,
});

export interface DefineClaimType extends Command {
  readonly commandName: 'leave.define-claim-type';
  readonly kind: ClaimKind;
  readonly code: string;
  readonly name: BilingualName;
  readonly approvalSteps?: readonly string[];
  readonly attachmentRequired?: boolean;
  readonly currency?: string;
}

export interface ChangeClaimType extends Command {
  readonly commandName: 'leave.change-claim-type';
  readonly claimTypeId: string;
  readonly expectedVersion: number;
  readonly name?: BilingualName;
  readonly approvalSteps?: readonly string[];
  readonly attachmentRequired?: boolean;
  readonly active?: boolean;
}

export interface AddUsualClaimTypes extends Command {
  readonly commandName: 'leave.add-usual-claim-types';
}

const nameOf = (name: BilingualName): BilingualName | undefined => {
  const en = boundedText(name.en, 120);
  const ar = boundedText(name.ar, 120) ?? en;

  return en === undefined || ar === undefined ? undefined : { en, ar };
};

type Checked = Pick<ClaimTypeState, 'name' | 'approvalSteps' | 'currency'>;

const checkedDefinition = (
  command: Omit<DefineClaimType, 'commandName'>,
): Result<Checked, HandlerFailure> => {
  const steps = checkedClaimSteps(command.approvalSteps ?? DEFAULT_CLAIM_STEPS);
  const name = nameOf(command.name);
  const currency = command.kind === 'expense' ? (command.currency ?? DEFAULT_CURRENCY) : undefined;

  if (!steps.ok) return refusedBy(steps.error);
  if (name === undefined || !CODE.test(command.code)) {
    return refusedBy(claimRefusal('claim_type_invalid'));
  }
  if (currency !== undefined && !CURRENCY.test(currency)) {
    return refusedBy(claimRefusal('claim_amount_invalid'));
  }
  return success({
    name,
    approvalSteps: steps.value,
    ...(currency === undefined ? {} : { currency }),
  });
};

const defineOne = async (
  dependencies: LeaveDependencies,
  command: Omit<DefineClaimType, 'commandName'>,
): Promise<Result<ClaimTypeView, HandlerFailure>> => {
  const checked = checkedDefinition(command);

  if (!checked.ok) return checked;

  const now = dependencies.clock.now();
  const state: ClaimTypeState = {
    id: uuidV7(now.getTime()),
    tenantId: currentTenant(),
    kind: command.kind,
    code: command.code,
    ...checked.value,
    attachmentRequired: command.attachmentRequired ?? false,
    active: true,
    version: 1,
  };

  return dependencies.unitOfWork.execute(async (transaction) => {
    const existing = await dependencies.stores.claims.types(transaction);

    if (existing.some((one) => one.code === state.code)) {
      return conflicted<ClaimTypeView>('A claim type with that code already exists.');
    }
    await dependencies.stores.claims.insertType(transaction, state);
    return success(claimTypeView(state));
  });
};

export const defineClaimTypeHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<DefineClaimType, ClaimTypeView> => ({
  commandName: 'leave.define-claim-type',
  permission: LeavePermissions.policyManage,
  handle: (command) => defineOne(dependencies, command),
});

const changedType = (
  found: ClaimTypeState,
  command: ChangeClaimType,
): Result<ClaimTypeState, HandlerFailure> => {
  const steps =
    command.approvalSteps === undefined ? undefined : checkedClaimSteps(command.approvalSteps);

  if (steps !== undefined && !steps.ok) return refusedBy(steps.error);
  return success({
    ...found,
    name: nameOf(command.name ?? found.name) ?? found.name,
    approvalSteps: steps?.value ?? found.approvalSteps,
    attachmentRequired: command.attachmentRequired ?? found.attachmentRequired,
    active: command.active ?? found.active,
  });
};

export const changeClaimTypeHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<ChangeClaimType, ClaimTypeView> => ({
  commandName: 'leave.change-claim-type',
  permission: LeavePermissions.policyManage,

  handle: (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const found = await dependencies.stores.claims.typeById(transaction, command.claimTypeId);

      if (found === undefined) return notFound<ClaimTypeView>('claim type');

      const changed = changedType(found, command);

      if (!changed.ok) return changed;

      if (
        !(await dependencies.stores.claims.updateType(
          transaction,
          changed.value,
          command.expectedVersion,
        ))
      ) {
        return conflicted<ClaimTypeView>('The claim type changed meanwhile. Reload and try again.');
      }
      return success(claimTypeView({ ...changed.value, version: command.expectedVersion + 1 }));
    }),
});

/** The usual types, added once; a type whose code is already there is left as HR made it. */
export const addUsualClaimTypesHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<AddUsualClaimTypes, { readonly added: number }> => ({
  commandName: 'leave.add-usual-claim-types',
  permission: LeavePermissions.policyManage,

  handle: async () => {
    const existing = await dependencies.unitOfWork.execute((transaction) =>
      dependencies.stores.claims.types(transaction),
    );
    const codes = new Set(existing.map((one) => one.code));
    let added = 0;

    for (const usual of USUAL_CLAIM_TYPES.filter((one) => !codes.has(one.code))) {
      const made = await defineOne(dependencies, {
        ...usual,
        attachmentRequired: usual.kind === 'expense',
      });

      if (made.ok) added += 1;
    }
    return success({ added });
  },
});

interface ReadClaimTypes<TName extends string> extends Query {
  readonly queryName: TName;
  readonly kind?: ClaimKind;
}

export type ReadOwnClaimTypes = ReadClaimTypes<'leave.my-claim-types'>;
export type ReadClaimTypesRegister = ReadClaimTypes<'leave.claim-types'>;

const typesReader = <TName extends string>(
  dependencies: LeaveDependencies,
  queryName: TName,
  permission: string,
  activeOnly: boolean,
): QueryHandler<ReadClaimTypes<TName>, readonly ClaimTypeView[]> => ({
  queryName,
  permission,
  handle: async (query) => {
    const types = await dependencies.unitOfWork.execute((transaction) =>
      dependencies.stores.claims.types(transaction, query.kind),
    );

    return success(types.filter((one) => !activeOnly || one.active).map(claimTypeView));
  },
});

/** What an employee may choose from (active only), and HR's full list. */
export const claimTypeReadHandlers = (
  dependencies: LeaveDependencies,
): readonly QueryHandler<ReadClaimTypes<string>, readonly ClaimTypeView[]>[] => [
  typesReader(dependencies, 'leave.my-claim-types', LeavePermissions.requestOwn, true),
  typesReader(dependencies, 'leave.claim-types', LeavePermissions.read, false),
];
