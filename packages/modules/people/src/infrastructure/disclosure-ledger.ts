import type { Transaction } from '@work/kernel';

import type { DisclosurePort } from '../application/people-ports.js';
import { insertRow } from './row-writer.js';

/**
 * The durable record of who was shown a government identifier's value (M-8).
 *
 * Written in the transaction of the read that disclosed it, so a value the response carries is a
 * value the ledger holds: if the insert fails, the read fails, and nobody is shown a number that
 * was never recorded. The row holds the kind of identifier and the person, never the value.
 *
 * A structured log line is still written, through `also`, so a pipeline that alerts on disclosures
 * keeps working; the ledger is what the company can query.
 */
export class LedgerDisclosureLog implements DisclosurePort {
  public constructor(private readonly also?: DisclosurePort) {}

  public async recordDisclosure(
    disclosure: {
      readonly tenantId: string;
      readonly actor: string;
      readonly personId: string;
      readonly identifierType: string;
      readonly at: Date;
    },
    transaction?: Transaction,
  ): Promise<void> {
    if (transaction === undefined) {
      throw new Error('A disclosure can only be recorded inside the read that made it.');
    }
    await insertRow(
      transaction,
      'identifier_disclosure',
      {
        tenant_id: disclosure.tenantId,
        person_id: disclosure.personId,
        identifier_type: disclosure.identifierType,
        actor: disclosure.actor,
        disclosed_at: disclosure.at,
      },
      disclosure.at,
    );
    await this.also?.recordDisclosure(disclosure, transaction);
  }
}
