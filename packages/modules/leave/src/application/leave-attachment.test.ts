import { describe, expect, it } from 'vitest';

import { ADMINISTRATOR, attempt, configured, withOpeningBalance } from './leave-scenarios.js';

/**
 * A type that requires a document is not satisfied by a reference Leave cannot vouch for
 * (security review M1). A blank reference is no document, and an employee's own request carries
 * none at all, so such leave goes through HR until Documents can verify the file.
 */

const requiringAttachment = async () => {
  const configuration = await configured({ limits: { attachmentRequiredBeyondMinutes: 0 } });

  await withOpeningBalance(configuration, 9600);
  return configuration;
};

const reasonOf = (result: Awaited<ReturnType<typeof attempt>>): string =>
  result.ok ? '' : JSON.stringify(result.error);

describe('an attachment a type requires', () => {
  it('is not satisfied by a blank reference', async () => {
    const configuration = await requiringAttachment();

    const refused = await configuration.harness.as(ADMINISTRATOR, () =>
      attempt(configuration.harness, {
        commandName: 'leave.raise-request',
        employmentId: configuration.employmentId,
        leaveTypeId: configuration.leaveTypeId,
        fromDate: '2026-06-15',
        toDate: '2026-06-16',
        attachmentReference: '   ',
      }),
    );

    expect(reasonOf(refused)).toContain('attachment_required');
  });

  it('is never satisfied on an employee’s own request, whatever reference is sent', async () => {
    const configuration = await requiringAttachment();

    configuration.harness.audience.employs('user:sara', configuration.employmentId);

    const refused = await configuration.harness.as('user:sara', () =>
      attempt(configuration.harness, {
        commandName: 'leave.raise-own-request',
        leaveTypeId: configuration.leaveTypeId,
        fromDate: '2026-06-15',
        toDate: '2026-06-16',
        attachmentReference: 'docs://anything',
      }),
    );

    expect(reasonOf(refused)).toContain('attachment_required');
  });
});
