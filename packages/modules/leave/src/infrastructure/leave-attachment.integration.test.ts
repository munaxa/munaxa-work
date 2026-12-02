import { uuidV7 } from '@work/kernel';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  CONNECTION,
  TENANT_A,
  TENANT_B,
  openLeaveFixture,
  requireDatabaseInCi,
  type LeaveFixture,
} from './leave-database.fixture.js';
import { aRequest, configuredTenant } from './leave-fixtures.js';
import type { LeaveAttachmentState } from '../domain/leave-attachment.js';

/**
 * Documents attached to leave requests (ADR-0086), in PostgreSQL: the bytes come back as stored,
 * a file is claimed once, and another company never reaches it.
 */

const describeIfDatabase = CONNECTION === undefined ? describe.skip : describe;

requireDatabaseInCi('Leave attachments');

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);

describeIfDatabase('Leave attachments, in PostgreSQL', () => {
  let fixture: LeaveFixture;
  let employmentId: string;
  let leaveTypeId: string;
  let leavePolicyId: string;

  const anAttachment = (): LeaveAttachmentState => ({
    id: uuidV7(),
    tenantId: TENANT_A,
    employmentId,
    uploadedBy: 'user:sara',
    fileName: 'note.pdf',
    mediaType: 'application/pdf',
    sizeBytes: PDF.byteLength,
    sha256: '0'.repeat(64),
    version: 0,
  });

  beforeAll(async () => {
    fixture = await openLeaveFixture('leave_fixture_role');
  });

  afterAll(async () => {
    await fixture.close();
  });

  beforeEach(async () => {
    await fixture.truncate();
    employmentId = await fixture.seedEmployment(TENANT_A, '2024-01-15');

    const configured = await fixture.asTenant(TENANT_A, (transaction) =>
      configuredTenant(transaction, fixture.stores, TENANT_A),
    );

    leaveTypeId = configured.leaveTypeId;
    leavePolicyId = configured.leavePolicyId;
  });

  it('stores the bytes, links them to one request once, and reads them back', async () => {
    const attachment = anAttachment();
    const request = aRequest(TENANT_A, employmentId, leaveTypeId, leavePolicyId);
    const other = aRequest(TENANT_A, employmentId, leaveTypeId, leavePolicyId);

    const claims = await fixture.asTenant(TENANT_A, async (transaction) => {
      await fixture.stores.attachments.insert(transaction, attachment, PDF);
      await fixture.stores.requests.insert(transaction, request);
      await fixture.stores.requests.insert(transaction, other);
      return [
        await fixture.stores.attachments.claim(transaction, attachment.id, request.id),
        await fixture.stores.attachments.claim(transaction, attachment.id, other.id),
      ];
    });

    expect(claims).toEqual([true, false]);

    const [found, content] = await fixture.asTenant(TENANT_A, async (transaction) => [
      await fixture.stores.attachments.forRequest(transaction, request.id),
      await fixture.stores.attachments.content(transaction, attachment.id),
    ]);

    expect(found?.sizeBytes).toBe(PDF.byteLength);
    expect([...(content ?? [])]).toEqual([...PDF]);
  });

  it('refuses bytes that do not match the recorded size, and another company never sees them', async () => {
    const attachment = anAttachment();

    await expect(
      fixture.asTenant(TENANT_A, (transaction) =>
        fixture.stores.attachments.insert(transaction, { ...attachment, sizeBytes: 1 }, PDF),
      ),
    ).rejects.toThrow(/leave_request_attachment_size_check|check constraint/);

    await fixture.asTenant(TENANT_A, (transaction) =>
      fixture.stores.attachments.insert(transaction, attachment, PDF),
    );

    const elsewhere = await fixture.asTenant(TENANT_B, (transaction) =>
      fixture.stores.attachments.content(transaction, attachment.id),
    );

    expect(elsewhere).toBeUndefined();
  });

  it('counts a person’s unclaimed files and removes the stale ones (review M-2)', async () => {
    const waiting = anAttachment();
    const claimed = anAttachment();
    const request = aRequest(TENANT_A, employmentId, leaveTypeId, leavePolicyId);

    const [before, removed, after] = await fixture.asTenant(TENANT_A, async (transaction) => {
      await fixture.stores.attachments.insert(transaction, waiting, PDF);
      await fixture.stores.attachments.insert(transaction, claimed, PDF);
      await fixture.stores.requests.insert(transaction, request);
      await fixture.stores.attachments.claim(transaction, claimed.id, request.id);
      return [
        await fixture.stores.attachments.unclaimedBy(transaction, 'user:sara'),
        await fixture.stores.attachments.removeUnclaimedBefore(
          transaction,
          new Date(Date.now() + 60_000),
        ),
        await fixture.stores.attachments.unclaimedBy(transaction, 'user:sara'),
      ];
    });

    expect([before, removed, after]).toEqual([1, 1, 0]);
  });
});
