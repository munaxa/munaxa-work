import {
  success,
  type HandlerFailure,
  type Query,
  type QueryHandler,
  type Result,
} from '@work/kernel';

import type { PayslipView } from '../contracts/views.js';
import { notFound } from './payroll-context.js';
import { noPayrollAudience } from './payroll-audience-port.js';
import { PayrollPermissions } from './payroll-permissions.js';
import { readPayslipHandler } from './result-queries.js';
import { ownView, readMyPayslipHandler, type OwnPayslipView } from './self-service-queries.js';
import type { PayrollDependencies } from './payroll-dependencies.js';
import type {
  Bilingual,
  PayslipHeader,
  PayslipHeaderAnswer,
  PayslipHeaderRequest,
} from './payslip-header-port.js';

export type {
  Bilingual,
  PayslipHeader,
  PayslipHeaderAnswer,
  PayslipHeaderPort,
  PayslipHeaderRequest,
} from './payslip-header-port.js';

/**
 * The payslip as a formal document (owner, 8 Dec 2026): the company logo, the employee's details,
 * then income, deductions and net pay. The employee reads their own (`payroll.read-own`); payroll
 * reads anyone's (`payroll.read-result`, which needs the salary role).
 *
 * The details come from the modules that own them, through `PayslipHeaderPort`, as at the end of
 * the pay month. Every detail is optional: one a source cannot give is left blank on the document,
 * never guessed, and never stops the payslip from being shown.
 */

export interface PayslipDocumentView {
  readonly payslip: OwnPayslipView;
  readonly header: PayslipHeader;
  /** Names for the line codes: pay components and the group's own deductions. */
  readonly lineNames: Readonly<Record<string, Bilingual>>;
  readonly hasLogo: boolean;
}

export interface ReadMyPayslipDocument extends Query {
  readonly queryName: 'payroll.my-payslip-document';
  readonly payrollResultId: string;
}

export interface ReadPayslipDocument extends Query {
  readonly queryName: 'payroll.payslip-document';
  readonly payrollResultId: string;
}

const NO_ANSWER: PayslipHeaderAnswer = { header: {}, componentNames: {} };

const documentOf = async (
  dependencies: PayrollDependencies,
  employmentId: string,
  payslip: OwnPayslipView,
): Promise<Result<PayslipDocumentView, HandlerFailure>> => {
  const context = await dependencies.unitOfWork.execute(async (transaction) => {
    const result = await dependencies.stores.results.byId(transaction, payslip.payrollResultId);
    const run =
      result === undefined
        ? undefined
        : await dependencies.stores.runs.byId(transaction, result.payrollRunId);
    const group =
      run === undefined
        ? undefined
        : await dependencies.stores.groups.byId(transaction, run.payrollGroupId);
    if (group === undefined) return undefined;
    const definitions = await dependencies.stores.deductionDefinitions.forGroup(
      transaction,
      group.payrollGroupId,
    );
    const hasLogo = await dependencies.stores.companyLogo.exists(transaction);
    return { group, definitions, hasLogo };
  });
  if (context === undefined) return notFound<PayslipDocumentView>('payroll-result');

  const answer = await headerOf(dependencies, {
    employmentId,
    legalEntityId: context.group.legalEntityId,
    periodStart: payslip.periodStart,
    periodEnd: payslip.periodEnd,
    componentCodes: [...new Set(payslip.earnings.map((line) => line.code))],
  });
  const deductionNames = Object.fromEntries(
    context.definitions.map((definition) => [definition.code, definition.name]),
  );
  return success({
    payslip,
    header: answer.header,
    lineNames: { ...answer.componentNames, ...deductionNames },
    hasLogo: context.hasLogo,
  });
};

/** A source that fails leaves the details blank; the payslip itself still shows. */
const headerOf = async (
  dependencies: PayrollDependencies,
  request: PayslipHeaderRequest,
): Promise<PayslipHeaderAnswer> => {
  if (dependencies.payslipHeader === undefined) return NO_ANSWER;
  try {
    return await dependencies.payslipHeader.headerFor(request);
  } catch {
    return NO_ANSWER;
  }
};

export const readMyPayslipDocumentHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ReadMyPayslipDocument, PayslipDocumentView> => ({
  queryName: 'payroll.my-payslip-document',
  permission: PayrollPermissions.readOwn,

  handle: async (query) => {
    const own = await (dependencies.audience ?? noPayrollAudience).ownEmployment();
    if (own === undefined) return notFound<PayslipDocumentView>('payroll-result');

    // The own-payslip read decides ownership and finalization; only its answer is used.
    const found = await readMyPayslipHandler(dependencies).handle({
      queryName: 'payroll.my-payslip',
      payrollResultId: query.payrollResultId,
    });
    if (!found.ok) return found;
    return documentOf(dependencies, own, found.value);
  },
});

export const readPayslipDocumentHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ReadPayslipDocument, PayslipDocumentView> => ({
  queryName: 'payroll.payslip-document',
  permission: PayrollPermissions.readResult,

  handle: async (query) => {
    const found: Result<PayslipView, HandlerFailure> = await readPayslipHandler(
      dependencies,
    ).handle({ queryName: 'payroll.payslip', payrollResultId: query.payrollResultId });
    if (!found.ok) return found;
    return documentOf(dependencies, found.value.employmentId, ownView(found.value));
  },
});
