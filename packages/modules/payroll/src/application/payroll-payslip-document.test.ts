import { describe, expect, it } from 'vitest';

import { ADMIN, APPROVER, calculated, configured, type Configured } from './payroll-scenarios.js';
import { ask, attempt, harnessFor, send, tryAsk } from './payroll-test-harness.js';
import { PayrollPermissions } from './payroll-permissions.js';
import type { PayslipDocumentView, PayslipHeaderRequest } from './payslip-document.js';
import type { CompanyLogoFile } from './company-logo.use-case.js';

/**
 * The payslip as a formal document (owner, 8 Dec 2026): the employee's details from the modules
 * that own them, line names, and the company logo. Only one's own, once finalized; payroll reads
 * anyone's. A details source that fails leaves the details blank and the payslip still shows.
 */

const EMPLOYEE = 'user:employee';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);

const finalizedResult = async (configuration: Configured): Promise<string> => {
  const run = await calculated(configuration);
  const { harness } = configuration;
  await harness.as(APPROVER, () =>
    send(harness, { commandName: 'payroll.approve', payrollRunId: run.payrollRunId }),
  );
  await harness.as(ADMIN, () =>
    send(harness, { commandName: 'payroll.finalize', payrollRunId: run.payrollRunId }),
  );
  const results = await harness.as(ADMIN, () =>
    ask<{ items: readonly { payrollResultId: string }[] }>(harness, {
      queryName: 'payroll.results',
      payrollRunId: run.payrollRunId,
    }),
  );
  return results.items[0]?.payrollResultId ?? '';
};

const asked: PayslipHeaderRequest[] = [];
const header = {
  headerFor: (request: PayslipHeaderRequest) => {
    asked.push(request);
    return Promise.resolve({
      header: {
        employmentNumber: 'EMP-2021-000004',
        employeeName: { en: 'Sara Haddad', ar: 'سارة حداد' },
        hireDate: '2021-03-01',
        attendedDays: 21,
      },
      componentNames: { salary: { en: 'Basic salary', ar: 'الراتب الأساسي' } },
    });
  },
};

describe('the payslip document', () => {
  it('gives me my own payslip with my details, line names and whether a logo is set', async () => {
    const configuration = await configured({ payslipHeader: header });
    const payrollResultId = await finalizedResult(configuration);
    configuration.harness.actingAsEmployment(configuration.employmentId);

    const document = await configuration.harness.as(EMPLOYEE, () =>
      ask<PayslipDocumentView>(configuration.harness, {
        queryName: 'payroll.my-payslip-document',
        payrollResultId,
      }),
    );

    expect(document.header.employmentNumber).toBe('EMP-2021-000004');
    expect(document.header.attendedDays).toBe(21);
    expect(document.payslip.net.amountMinor).toBe('1000000');
    expect(document.hasLogo).toBe(false);
    expect(asked.at(-1)).toMatchObject({
      employmentId: configuration.employmentId,
      periodStart: '2026-06-01',
      periodEnd: '2026-06-30',
    });
    expect(document.payslip).not.toHaveProperty('employmentId');
  });

  it("does not give me a colleague's payslip document", async () => {
    const configuration = await configured({ payslipHeader: header, employments: 2 });
    const payrollResultId = await finalizedResult(configuration);
    configuration.harness.actingAsEmployment('somebody-else');

    const refused = await configuration.harness.as(EMPLOYEE, () =>
      tryAsk(configuration.harness, { queryName: 'payroll.my-payslip-document', payrollResultId }),
    );
    expect(refused.ok).toBe(false);
  });

  it('still shows the payslip, with blank details, when the details cannot be read', async () => {
    const failing = { headerFor: () => Promise.reject(new Error('Identity is down')) };
    const configuration = await configured({ payslipHeader: failing });
    const payrollResultId = await finalizedResult(configuration);

    const document = await configuration.harness.as(ADMIN, () =>
      ask<PayslipDocumentView>(configuration.harness, {
        queryName: 'payroll.payslip-document',
        payrollResultId,
      }),
    );
    expect(document.header).toEqual({});
    expect(document.payslip.net.amountMinor).toBe('1000000');
  });
});

describe('the company logo', () => {
  it('is set by payroll, read by employees, and removed', async () => {
    const configuration = await configured();
    const { harness } = configuration;

    await harness.as(ADMIN, () =>
      send(harness, {
        commandName: 'payroll.upload-company-logo',
        mediaType: 'image/png',
        content: PNG,
      }),
    );
    const read = await harness.as(EMPLOYEE, () =>
      ask<CompanyLogoFile>(harness, { queryName: 'payroll.my-company-logo' }),
    );
    expect(read.mediaType).toBe('image/png');

    await harness.as(ADMIN, () => send(harness, { commandName: 'payroll.remove-company-logo' }));
    const gone = await harness.as(EMPLOYEE, () =>
      tryAsk(harness, { queryName: 'payroll.my-company-logo' }),
    );
    expect(gone.ok).toBe(false);
  });

  it('refuses a file that is not the image it says, and SVG', async () => {
    const configuration = await configured();
    const { harness } = configuration;
    const html = new TextEncoder().encode('<html><script>alert(1)</script></html>');

    for (const [mediaType, content] of [
      ['image/png', html],
      ['image/svg+xml', html],
      ['image/jpeg', PNG],
    ] as const) {
      const refused = await harness.as(ADMIN, () =>
        attempt(harness, { commandName: 'payroll.upload-company-logo', mediaType, content }),
      );
      expect(refused.ok).toBe(false);
    }
  });

  it('lets only those who may change it ask first, before an upload is read', async () => {
    const manager = harnessFor({ permissions: [PayrollPermissions.manage] });
    const employee = harnessFor({ permissions: [PayrollPermissions.readOwn] });
    const query = { queryName: 'payroll.may-change-company-logo' };

    expect((await manager.as(ADMIN, () => tryAsk(manager, query))).ok).toBe(true);
    expect((await employee.as(EMPLOYEE, () => tryAsk(employee, query))).ok).toBe(false);
  });
});
