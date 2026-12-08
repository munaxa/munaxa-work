import { describe, expect, it } from 'vitest';

import { ADMINISTRATOR, attempt, configured, type Configured } from './leave-scenarios.js';
import type { ClaimTypeView } from './claim-types.use-case.js';
import type { ClaimView } from './claim-queries.js';
import type { LeaveAttachmentDownload, LeaveAttachmentUploaded } from './attachment.use-case.js';

/**
 * Overtime claims and reimbursement requests (ADR-0087): asked by the employee, decided in order by
 * the direct manager and the HR officer, and opened only by them.
 */

const SARA = 'user:sara';
const OMAR = 'user:omar';
const RAMI = 'user:rami';

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);

interface World {
  readonly configuration: Configured;
  readonly types: readonly ClaimTypeView[];
}

type Outcome = { ok: boolean; value?: unknown; error?: unknown };

const valueOf = <TValue>(result: Outcome): TValue => {
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.error)}`);
  return result.value as TValue;
};

const send = (w: { configuration: Configured }, actor: string, command: Record<string, unknown>) =>
  w.configuration.harness.as(actor, () =>
    attempt(w.configuration.harness, command as never),
  ) as Promise<Outcome>;

const ask = (w: World, actor: string, query: Record<string, unknown>) =>
  w.configuration.harness.as(actor, () =>
    w.configuration.harness.dispatcher.ask(query as never),
  ) as Promise<Outcome>;

const world = async (): Promise<World> => {
  const configuration = await configured();
  const { harness } = configuration;
  const omar = harness.employment.addOne();
  const rami = harness.employment.addOne();

  harness.audience.employs(SARA, configuration.employmentId);
  harness.audience.employs(OMAR, omar);
  harness.audience.employs(RAMI, rami);
  harness.audience.reportsTo(configuration.employmentId, omar);

  valueOf(
    await send({ configuration }, ADMINISTRATOR, { commandName: 'leave.add-usual-claim-types' }),
  );

  const types = valueOf<ClaimTypeView[]>(
    await harness.as(SARA, () =>
      harness.dispatcher.ask({ queryName: 'leave.my-claim-types' } as never),
    ),
  );
  return { configuration, types };
};

const typeOf = (w: World, code: string): ClaimTypeView => {
  const found = w.types.find((one) => one.code === code);

  if (found === undefined) throw new Error(`no type ${code}`);
  return found;
};

const overtime = (w: World, extra: Record<string, unknown> = {}) =>
  send(w, SARA, {
    commandName: 'leave.raise-own-claim',
    claimTypeId: typeOf(w, 'overtime-working-day').claimTypeId,
    workDate: '2026-06-14',
    startTime: '17:00',
    endTime: '19:30',
    project: 'Warehouse move',
    ...extra,
  });

const mine = async (w: World): Promise<ClaimView[]> =>
  valueOf<ClaimView[]>(await ask(w, SARA, { queryName: 'leave.my-claims' }));

const decide = (w: World, actor: string, door: string, claim: ClaimView, decision = 'approved') =>
  send(w, actor, {
    commandName: door,
    claimId: claim.claimId,
    decision,
    expectedVersion: claim.version,
  });

describe('overtime and reimbursement claims', () => {
  it('offers the usual types, and goes from the manager to HR to approved', async () => {
    const w = await world();

    expect(w.types.map((one) => one.kind)).toContain('expense');
    valueOf(await overtime(w));

    const [asked] = await mine(w);

    expect([asked?.minutes, asked?.awaiting, asked?.state]).toEqual([
      150,
      'line_manager',
      'pending_approval',
    ]);
    valueOf(await decide(w, OMAR, 'leave.decide-team-claim', asked as ClaimView));

    const [managed] = await mine(w);

    expect(managed?.awaiting).toBe('hr');
    valueOf(await decide(w, RAMI, 'leave.decide-claim', managed as ClaimView));
    expect((await mine(w))[0]?.state).toBe('approved');
  });

  it('decides only in turn, never one’s own, and never another manager’s report', async () => {
    const w = await world();

    valueOf(await overtime(w));

    const [asked] = (await mine(w)) as [ClaimView];

    expect(JSON.stringify(await decide(w, RAMI, 'leave.decide-claim', asked))).toContain(
      'not_your_approval_step',
    );
    expect(JSON.stringify(await decide(w, SARA, 'leave.decide-claim', asked))).toContain(
      'self_approval_not_permitted',
    );
    expect(JSON.stringify(await decide(w, RAMI, 'leave.decide-team-claim', asked))).toContain(
      'not_found',
    );
  });

  it('needs a receipt for an expense, and opens it for the employee, the manager and HR', async () => {
    const w = await world();
    const fuel = typeOf(w, 'vehicle-fuel').claimTypeId;
    const raise = (attachmentId?: string) =>
      send(w, SARA, {
        commandName: 'leave.raise-own-claim',
        claimTypeId: fuel,
        workDate: '2026-06-10',
        amount: '12.5',
        ...(attachmentId === undefined ? {} : { attachmentId }),
      });

    expect(JSON.stringify(await raise())).toContain('attachment_required');

    const uploaded = valueOf<LeaveAttachmentUploaded>(
      await send(w, SARA, {
        commandName: 'leave.upload-own-attachment',
        fileName: 'receipt.pdf',
        mediaType: 'application/pdf',
        content: PDF,
      }),
    );

    valueOf(await raise(uploaded.attachmentId));

    const [claim] = (await mine(w)) as [ClaimView];

    expect([claim.amount, claim.currency, claim.hasDocument]).toEqual(['12.500', 'JOD', true]);
    for (const [actor, queryName] of [
      [SARA, 'leave.my-claim-document'],
      [OMAR, 'leave.team-claim-document'],
      [RAMI, 'leave.claim-document'],
    ] as const) {
      const file = valueOf<LeaveAttachmentDownload>(
        await ask(w, actor, { queryName, claimId: claim.claimId }),
      );

      expect(file.content.byteLength).toBe(PDF.length);
    }
    for (const [actor, queryName] of [
      [RAMI, 'leave.my-claim-document'],
      [RAMI, 'leave.team-claim-document'],
    ] as const) {
      expect(JSON.stringify(await ask(w, actor, { queryName, claimId: claim.claimId }))).toContain(
        'not_found',
      );
    }
  });

  it('refuses times, amounts and dates that do not make sense', async () => {
    const w = await world();

    expect(JSON.stringify(await overtime(w, { endTime: '16:00' }))).toContain('claim_time_invalid');
    expect(JSON.stringify(await overtime(w, { workDate: '2026-07-01' }))).toContain(
      'claim_date_invalid',
    );
    expect(
      JSON.stringify(
        await send(w, SARA, {
          commandName: 'leave.raise-own-claim',
          claimTypeId: typeOf(w, 'hospitality').claimTypeId,
          workDate: '2026-06-10',
          amount: '1.2345',
        }),
      ),
    ).toContain('claim_amount_invalid');
  });

  it('can be taken back while pending, and is then decided by nobody', async () => {
    const w = await world();

    valueOf(await overtime(w));

    const [asked] = (await mine(w)) as [ClaimView];

    valueOf(
      await send(w, SARA, {
        commandName: 'leave.withdraw-own-claim',
        claimId: asked.claimId,
        expectedVersion: asked.version,
      }),
    );

    const [withdrawn] = (await mine(w)) as [ClaimView];

    expect(withdrawn.state).toBe('withdrawn');
    expect(JSON.stringify(await decide(w, OMAR, 'leave.decide-team-claim', withdrawn))).toContain(
      'claim_not_pending',
    );
  });

  it('follows the steps HR sets on a type, for claims made after', async () => {
    const w = await world();
    const type = typeOf(w, 'overtime-working-day');

    valueOf(
      await send(w, ADMINISTRATOR, {
        commandName: 'leave.change-claim-type',
        claimTypeId: type.claimTypeId,
        approvalSteps: ['hr'],
        expectedVersion: type.version,
      }),
    );
    valueOf(await overtime(w));
    expect((await mine(w))[0]?.awaiting).toBe('hr');
  });

  it('refuses the same overtime hours twice, until the first is taken back', async () => {
    const w = await world();

    valueOf(await overtime(w));
    expect(JSON.stringify(await overtime(w, { startTime: '19:00', endTime: '20:00' }))).toContain(
      'claim_overlaps',
    );
    valueOf(await overtime(w, { startTime: '19:30', endTime: '20:00' }));

    const first = (await mine(w)).find((one) => one.startTime === '17:00') as ClaimView;

    valueOf(
      await send(w, SARA, {
        commandName: 'leave.withdraw-own-claim',
        claimId: first.claimId,
        expectedVersion: first.version,
      }),
    );
    valueOf(await overtime(w, { startTime: '18:00', endTime: '19:00' }));
  });

  it('refuses a currency that does not exist', async () => {
    const w = await world();
    const define = (currency: string) =>
      send(w, ADMINISTRATOR, {
        commandName: 'leave.define-claim-type',
        kind: 'expense',
        code: `parking-${currency.toLowerCase()}`,
        name: { en: 'Parking', ar: 'مواقف' },
        currency,
      });

    expect(JSON.stringify(await define('JDO'))).toContain('claim_amount_invalid');
    valueOf(await define('USD'));
  });
});

describe('approved overtime for payroll (8 Dec 2026)', () => {
  const period = (w: World) =>
    ask(w, ADMINISTRATOR, {
      queryName: 'leave.payroll-period',
      employmentIds: [w.configuration.employmentId],
      periodStart: '2026-06-01',
      periodEnd: '2026-06-30',
    });

  it('publishes only approved overtime, with the day its type states', async () => {
    const w = await world();

    valueOf(await overtime(w));
    valueOf(
      await overtime(w, {
        claimTypeId: typeOf(w, 'overtime-rest-day').claimTypeId,
        workDate: '2026-06-12',
        startTime: '09:00',
        endTime: '13:00',
      }),
    );
    type Page = { items: { overtime?: { minutes: number; dayKind: string }[] }[] };
    expect(valueOf<Page>(await period(w)).items[0]?.overtime).toBeUndefined();

    for (const asked of await mine(w)) {
      valueOf(await decide(w, OMAR, 'leave.decide-team-claim', asked));
    }
    for (const managed of await mine(w)) {
      valueOf(await decide(w, RAMI, 'leave.decide-claim', managed));
    }

    const published = valueOf<Page>(await period(w)).items[0]?.overtime ?? [];
    // Oldest first: the rest day (12 June), then the working day (14 June).
    expect(published.map((o) => [o.minutes, o.dayKind])).toEqual([
      [240, 'rest'],
      [150, 'working'],
    ]);
  });
});
