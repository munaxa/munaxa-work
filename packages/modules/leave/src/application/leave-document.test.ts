import { describe, expect, it } from 'vitest';

import { attempt, configured, withOpeningBalance, type Configured } from './leave-scenarios.js';
import type { LeaveAttachmentDownload, LeaveAttachmentUploaded } from './attachment.use-case.js';

/**
 * A document attached to a leave request (ADR-0086): the employee uploads it, the request claims it,
 * and only the people who may decide or read that request can open it again.
 */

const SARA = 'user:sara';
const OMAR = 'user:omar';
const RAMI = 'user:rami';
const DOCTOR = 'user:doctor';

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);
const NOT_A_PDF = new TextEncoder().encode('<html><script>alert(1)</script></html>');

interface World {
  readonly configuration: Configured;
}

const world = async (approvalSteps?: readonly string[]): Promise<World> => {
  const configuration = await configured({
    limits: { attachmentRequiredBeyondMinutes: 0 },
    ...(approvalSteps === undefined ? {} : { approvalSteps }),
  });
  const { harness } = configuration;
  const omar = harness.employment.addOne();
  const rami = harness.employment.addOne();

  await withOpeningBalance(configuration, 14 * 480);
  harness.audience.employs(SARA, configuration.employmentId);
  harness.audience.employs(OMAR, omar);
  harness.audience.employs(RAMI, rami);
  harness.audience.reportsTo(configuration.employmentId, omar);
  return { configuration };
};

const upload = (w: World, actor: string, content: Uint8Array = PDF) =>
  w.configuration.harness.as(actor, () =>
    attempt(w.configuration.harness, {
      commandName: 'leave.upload-own-attachment',
      fileName: '../../etc/sick note.pdf',
      mediaType: 'application/pdf',
      content,
    }),
  );

const raise = (w: World, actor: string, attachmentId?: string) =>
  w.configuration.harness.as(actor, () =>
    attempt(w.configuration.harness, {
      commandName: 'leave.raise-own-request',
      leaveTypeId: w.configuration.leaveTypeId,
      fromDate: '2026-06-15',
      toDate: '2026-06-16',
      ...(attachmentId === undefined ? {} : { attachmentId }),
    }),
  );

const open = (w: World, actor: string, queryName: string, leaveRequestId: string) =>
  w.configuration.harness.as(actor, () =>
    w.configuration.harness.dispatcher.ask<LeaveAttachmentDownload>({
      queryName,
      leaveRequestId,
    } as never),
  );

const valueOf = <TValue>(result: { ok: boolean; value?: unknown; error?: unknown }): TValue => {
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.error)}`);
  return result.value as TValue;
};

const withDocument = async (w: World): Promise<string> => {
  const uploaded = valueOf<LeaveAttachmentUploaded>(await upload(w, SARA));

  expect(uploaded.fileName).toBe('sick note.pdf');
  const { leaveRequestId } = valueOf<{ leaveRequestId: string }>(
    await raise(w, SARA, uploaded.attachmentId),
  );

  await w.configuration.harness.as(SARA, () =>
    attempt(w.configuration.harness, {
      commandName: 'leave.submit-own-request',
      leaveRequestId,
      expectedVersion: 1,
    }),
  );
  return leaveRequestId;
};

describe('a document attached to a leave request', () => {
  it('satisfies a type that needs one, and opens for the employee, HR and the manager', async () => {
    const w = await world();
    const id = await withDocument(w);

    for (const [actor, query] of [
      [SARA, 'leave.my-request-document'],
      [RAMI, 'leave.request-document'],
      [OMAR, 'leave.team-request-document'],
    ] as const) {
      const file = valueOf<LeaveAttachmentDownload>(await open(w, actor, query, id));

      expect([file.mediaType, file.content.byteLength]).toEqual(['application/pdf', PDF.length]);
    }
  });

  it('carries several files, listed and opened one by one by the same people (owner, 8 Dec 2026)', async () => {
    const w = await world();
    const first = valueOf<LeaveAttachmentUploaded>(await upload(w, SARA));
    const second = valueOf<LeaveAttachmentUploaded>(await upload(w, SARA));
    const { leaveRequestId } = valueOf<{ leaveRequestId: string }>(
      await w.configuration.harness.as(SARA, () =>
        attempt(w.configuration.harness, {
          commandName: 'leave.raise-own-request',
          leaveTypeId: w.configuration.leaveTypeId,
          fromDate: '2026-06-15',
          toDate: '2026-06-16',
          attachmentIds: [first.attachmentId, second.attachmentId],
        }),
      ),
    );

    for (const [actor, query] of [
      [SARA, 'leave.my-request-documents'],
      [RAMI, 'leave.request-documents'],
      [OMAR, 'leave.team-request-documents'],
    ] as const) {
      const listed = valueOf<readonly { attachmentId: string }[]>(
        await w.configuration.harness.as(actor, () =>
          w.configuration.harness.dispatcher.ask({ queryName: query, leaveRequestId } as never),
        ),
      );

      expect(listed.map((one) => one.attachmentId).sort()).toEqual(
        [first.attachmentId, second.attachmentId].sort(),
      );
    }
    const secondFile = valueOf<LeaveAttachmentDownload>(
      await w.configuration.harness.as(OMAR, () =>
        w.configuration.harness.dispatcher.ask({
          queryName: 'leave.team-request-document',
          leaveRequestId,
          attachmentId: second.attachmentId,
        } as never),
      ),
    );
    expect(secondFile.mediaType).toBe('application/pdf');

    const notTheirs = await w.configuration.harness.as(RAMI, () =>
      w.configuration.harness.dispatcher.ask({
        queryName: 'leave.team-request-documents',
        leaveRequestId,
      } as never),
    );
    expect(JSON.stringify(notTheirs)).toContain('not_found');
  });

  it('refuses more than five files on one request', async () => {
    const w = await world();
    const many = Array.from(
      { length: 6 },
      (_, index) => `0190a0a0-0000-7000-8000-00000000000${String(index)}`,
    );

    const refused = await w.configuration.harness.as(SARA, () =>
      attempt(w.configuration.harness, {
        commandName: 'leave.raise-own-request',
        leaveTypeId: w.configuration.leaveTypeId,
        fromDate: '2026-06-15',
        toDate: '2026-06-16',
        attachmentIds: many,
      }),
    );

    expect(JSON.stringify(refused)).toContain('too_many_attachments');
  });

  it('stays closed to anybody else', async () => {
    const w = await world();
    const id = await withDocument(w);

    for (const [actor, query] of [
      [RAMI, 'leave.my-request-document'],
      [RAMI, 'leave.team-request-document'],
      [DOCTOR, 'leave.medical-request-document'],
    ] as const) {
      expect(JSON.stringify(await open(w, actor, query, id))).toContain('not_found');
    }
  });

  it('opens for the doctor on their step, and for the manager too (owner decision)', async () => {
    const w = await world(['company_doctor', 'line_manager', 'hr']);
    const id = await withDocument(w);

    expect(
      valueOf<LeaveAttachmentDownload>(await open(w, DOCTOR, 'leave.medical-request-document', id))
        .content.byteLength,
    ).toBe(PDF.length);
    expect(
      valueOf<LeaveAttachmentDownload>(await open(w, OMAR, 'leave.team-request-document', id))
        .content.byteLength,
    ).toBe(PDF.length);
  });

  it('refuses a file that is not what it claims to be', async () => {
    const w = await world();

    expect(JSON.stringify(await upload(w, SARA, NOT_A_PDF))).toContain(
      'attachment_type_not_allowed',
    );
  });

  it('is claimed only by the person who uploaded it, and only once', async () => {
    const w = await world();
    const uploaded = valueOf<LeaveAttachmentUploaded>(await upload(w, SARA));

    expect(JSON.stringify(await raise(w, RAMI, uploaded.attachmentId))).toContain(
      'attachment_not_found',
    );
    valueOf(await raise(w, SARA, uploaded.attachmentId));
    expect(JSON.stringify(await raise(w, SARA, uploaded.attachmentId))).toContain(
      'attachment_not_found',
    );
  });

  it('keeps at most ten files waiting per person, and removes them after a day (review M-2)', async () => {
    const w = await world();

    // Ten: two requests' worth of five, so one refused request does not lock the next out.
    for (let file = 0; file < 10; file += 1) valueOf(await upload(w, SARA));
    expect(JSON.stringify(await upload(w, SARA))).toContain('attachment_limit_reached');

    const { clock } = w.configuration.harness;

    clock.set(new Date(clock.now().getTime() + 25 * 3_600_000));
    for (let file = 0; file < 5; file += 1) valueOf(await upload(w, SARA));
  });

  it('still leaves a type that needs one unsatisfied without it', async () => {
    const w = await world();

    expect(JSON.stringify(await raise(w, SARA))).toContain('attachment_required');
  });
});
