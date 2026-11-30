import type { Pool, PoolClient } from 'pg';
import {
  currentTenantId,
  type DomainEvent,
  type EventDispatcher,
  type Transaction,
  type TransactionalWork,
  type UnitOfWork,
} from '@work/kernel';

/**
 * The PostgreSQL Unit of Work.
 *
 * Everything that must be true of a write in this system is true here, once, so that no module
 * has to remember it:
 *
 * - The tenant is set with `set_config(..., true)` — transaction-local. On a pooled connection a
 *   session-level setting would survive the checkout and silently apply one request's tenant to
 *   the next request's queries, which is worse than having no row-level security at all,
 *   because it fails *open* and looks like it is working.
 * - Events are collected during the work and dispatched only after `commit` returns. Nothing
 *   outside can react to a change that then rolls back.
 * - A failure rolls back and dispatches nothing. So does a `commit` that PostgreSQL answers with
 *   ROLLBACK because a statement inside had already aborted the transaction (a handler that
 *   caught a constraint violation and returned): nothing is dispatched, a refusal it returned
 *   (`{ ok: false }`) is returned as it is, and anything else is an error
 *   (`TransactionRolledBackException`), never a success.
 *
 * Handler failures after commit do not roll anything back — they cannot, the transaction is
 * durable — so they surface as an error to the caller while the write stands. That is the honest
 * outcome: the business fact happened, and something downstream needs attention.
 */
/** The work returned normally, but PostgreSQL rolled the transaction back at `commit`. */
export class TransactionRolledBackException extends Error {
  public constructor() {
    super('The transaction was aborted by an earlier statement and rolled back at commit.');
    this.name = 'TransactionRolledBackException';
  }
}

export class PostgresUnitOfWork implements UnitOfWork {
  public constructor(
    private readonly pool: Pool,
    private readonly dispatcher: EventDispatcher,
  ) {}

  public async execute<TResult>(work: TransactionalWork<TResult>): Promise<TResult> {
    const tenantId = currentTenantId();
    const client = await this.pool.connect();
    const collected: DomainEvent[] = [];

    try {
      await client.query('begin');
      // Transaction-local: released at commit or rollback, never carried by the pooled
      // connection into whatever request checks it out next.
      await client.query('select set_config($1, $2, true)', ['app.tenant_id', tenantId]);

      const result = await work(transactionFor(client, tenantId, collected));

      // A transaction a statement aborted answers `commit` with ROLLBACK, without an error: work
      // that caught that statement's error and returned normally would otherwise "commit" nothing
      // and still dispatch events for writes that are gone (review 02 Addendum 3, L-A).
      const committed = await client.query('commit');
      if (committed.command !== 'COMMIT') {
        // A refusal the work returned stands: nothing it wrote survives, which is what a refusal
        // means. Anything else claimed to succeed, and did not.
        if (isRefusal(result)) return result;
        throw new TransactionRolledBackException();
      }
      // Only now. Before this line the facts are not durable.
      await this.dispatcher.dispatch(collected);
      return result;
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}

/** A `Result` failure, the shape every handler refusal has. */
const isRefusal = (result: unknown): boolean =>
  typeof result === 'object' &&
  result !== null &&
  (result as { readonly ok?: unknown }).ok === false;

const transactionFor = (
  client: PoolClient,
  tenantId: string,
  collected: DomainEvent[],
): Transaction => ({
  tenantId,
  collect: (events) => {
    collected.push(...events);
  },
  execute: async <TRow>(statement: string, parameters: readonly unknown[] = []) => {
    const result = await client.query<Record<string, unknown>>(statement, [...parameters]);
    return result.rows as TRow[];
  },
});
