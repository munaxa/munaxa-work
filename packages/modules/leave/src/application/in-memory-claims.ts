import type { Transaction } from '@work/kernel';

import type {
  ClaimDecisionState,
  ClaimKind,
  ClaimState,
  ClaimTypeState,
} from '../domain/leave-claim.js';
import type { ClaimFilter, ClaimStore } from './claim-ports.js';
import { UniqueViolation, scoped } from './in-memory-support.js';

/** Claims, their types and decisions, in memory (ADR-0087). */
export class InMemoryClaimStore implements ClaimStore {
  public readonly typeRows: ClaimTypeState[] = [];
  public readonly claimRows: ClaimState[] = [];
  public readonly decisionRows: ClaimDecisionState[] = [];

  public insertType(_transaction: Transaction, state: ClaimTypeState): Promise<void> {
    if (this.typeRows.some((one) => one.tenantId === state.tenantId && one.code === state.code)) {
      throw new UniqueViolation('leave_claim_type_code_key');
    }
    this.typeRows.push({ ...state, version: 1 });
    return Promise.resolve();
  }

  public updateType(
    transaction: Transaction,
    state: ClaimTypeState,
    expectedVersion: number,
  ): Promise<boolean> {
    return Promise.resolve(replace(this.typeRows, transaction, state, expectedVersion));
  }

  public types(transaction: Transaction, kind?: ClaimKind): Promise<readonly ClaimTypeState[]> {
    return Promise.resolve(
      scoped(this.typeRows, transaction).filter((one) => kind === undefined || one.kind === kind),
    );
  }

  public typeById(transaction: Transaction, id: string): Promise<ClaimTypeState | undefined> {
    return Promise.resolve(scoped(this.typeRows, transaction).find((one) => one.id === id));
  }

  public insert(_transaction: Transaction, claim: ClaimState): Promise<void> {
    this.claimRows.push({ ...claim, version: 1 });
    return Promise.resolve();
  }

  public update(
    transaction: Transaction,
    claim: ClaimState,
    expectedVersion: number,
  ): Promise<boolean> {
    return Promise.resolve(replace(this.claimRows, transaction, claim, expectedVersion));
  }

  public byId(transaction: Transaction, id: string): Promise<ClaimState | undefined> {
    return Promise.resolve(scoped(this.claimRows, transaction).find((one) => one.id === id));
  }

  public list(transaction: Transaction, filter: ClaimFilter): Promise<readonly ClaimState[]> {
    return Promise.resolve(
      scoped(this.claimRows, transaction)
        .filter(
          (one) =>
            (filter.employmentIds === undefined ||
              filter.employmentIds.includes(one.employmentId)) &&
            (filter.state === undefined || one.state === filter.state) &&
            (filter.kind === undefined || one.kind === filter.kind) &&
            (filter.workDate === undefined || one.workDate === filter.workDate),
        )
        .sort((a, b) => b.workDate.localeCompare(a.workDate) || b.id.localeCompare(a.id))
        .slice(0, filter.limit),
    );
  }

  public approvedOvertime(
    transaction: Transaction,
    employmentIds: readonly string[],
    window: { readonly from: string; readonly to: string; readonly limit: number },
  ): Promise<readonly ClaimState[]> {
    return Promise.resolve(
      scoped(this.claimRows, transaction)
        .filter(
          (one) =>
            employmentIds.includes(one.employmentId) &&
            one.kind === 'overtime' &&
            one.state === 'approved' &&
            one.workDate >= window.from &&
            one.workDate <= window.to,
        )
        .sort((a, b) => a.workDate.localeCompare(b.workDate) || a.id.localeCompare(b.id))
        .slice(0, window.limit),
    );
  }

  public insertDecision(_transaction: Transaction, decision: ClaimDecisionState): Promise<void> {
    if (decision.decidedBy === decision.requestedBy) {
      throw new Error('leave_claim_decision_self_check');
    }
    this.decisionRows.push(decision);
    return Promise.resolve();
  }

  public decisions(
    transaction: Transaction,
    claimId: string,
  ): Promise<readonly ClaimDecisionState[]> {
    return Promise.resolve(
      scoped(this.decisionRows, transaction)
        .filter((one) => one.claimId === claimId)
        .sort((a, b) => a.sequence - b.sequence),
    );
  }
}

const replace = <TState extends { id: string; tenantId: string; version: number }>(
  rows: TState[],
  transaction: Transaction,
  state: TState,
  expectedVersion: number,
): boolean => {
  const index = rows.findIndex(
    (one) =>
      one.id === state.id &&
      one.tenantId === transaction.tenantId &&
      one.version === expectedVersion,
  );

  if (index === -1) return false;
  rows.splice(index, 1, { ...state, version: expectedVersion + 1 });
  return true;
};
