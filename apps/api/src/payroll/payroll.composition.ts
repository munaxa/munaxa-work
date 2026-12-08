import { jordanCountryRules, parseJordanProfile } from '@work/country-packs';
import { payrollModule, postgresPayrollStores, systemClock } from '@work/payroll';
import {
  type Command,
  type Dispatcher,
  type HandlerFailure,
  type Query,
  type Result,
  type UnitOfWork,
  type WorkModule,
} from '@work/kernel';

import type { Asking } from './asking.js';
import { PayrollCompensationSource, PayrollEmploymentSource } from './payroll-sources.js';
import { PayrollAudienceDirectory } from './payroll-audience.js';
import { PayslipHeaderSource } from './payslip-header-source.js';
import { PayrollLoanSource } from './payroll-loan-source.js';
import {
  PayrollAttendanceSource,
  PayrollLeaveSource,
  PayrollOrganizationSource,
} from './payroll-period-sources.js';

/**
 * Payroll's composition, and the five adapters that are the whole of its cross-module surface.
 *
 * Payroll reaches Employment, Compensation, Attendance, Leave and Organization through their
 * **published application services**, never their repositories. Each call runs inside a **bounded
 * service grant** (ADR-0043), for the reason every phase since Phase 6 has established: running a
 * payroll must not make somebody a reader of the employment register, the attendance log, the leave
 * ledger or the compensation record. The user is checked for the *payroll* operation; the module
 * holds the narrow cross-domain read.
 *
 * Each grant here:
 *
 * - is entered *inside* a handler the pipeline has already authorized;
 * - permits an **explicit list** of permissions — never a wildcard, never a prefix;
 * - **cannot nest**, so authority is not accumulated by composition;
 * - leaves the tenant, the actor and the correlation identifier untouched;
 * - is **observable**: every elevation is logged with the operation that caused it.
 *
 * **No adapter writes anything.** There is no `create` and no `update` on any of them, and no
 * method that could change a fact in another module. The dependency points one way and Payroll
 * pulls (ADR-0058, ADR-0064).
 *
 * Two absences are load-bearing. `organization.export-structure` is **never called** — the payroll
 * path uses the bounded legal-entity read and nothing else, because an unbounded structure export
 * on a per-run path is exactly the read D-17 forbids. And there is no attendance overtime call,
 * because no approved-overtime contract exists to call (ADR-0065).
 */

/**
 * A dispatcher handed over after it exists.
 *
 * Payroll's handlers do not send Payroll commands, so there is no cycle in the module itself — but
 * its five adapters need the dispatcher that is assembled *from* that list. It refuses rather than
 * answering wrongly if used before attachment.
 */
export class DeferredPayrollDispatcher implements Asking {
  private dispatcher: Dispatcher | undefined;

  public attach(dispatcher: Dispatcher): void {
    this.dispatcher = dispatcher;
  }

  public ask<TResult>(query: Query): Promise<Result<TResult, HandlerFailure>> {
    return this.attached().ask<TResult>(query);
  }

  public send<TResult>(command: Command): Promise<Result<TResult, HandlerFailure>> {
    return this.attached().send<TResult>(command);
  }

  private attached(): Dispatcher {
    if (this.dispatcher === undefined) {
      throw new Error(
        'Payroll was used before the dispatcher was attached. The composition root must call attach().',
      );
    }
    return this.dispatcher;
  }
}

/** Everything Payroll needs, assembled. Registered by the identity module's composition. */
export const payrollModuleFor = (
  unitOfWork: UnitOfWork,
  dispatcher: DeferredPayrollDispatcher,
): WorkModule =>
  payrollModule({
    unitOfWork,
    stores: postgresPayrollStores(),
    employment: new PayrollEmploymentSource(dispatcher),
    compensation: new PayrollCompensationSource(dispatcher),
    attendance: new PayrollAttendanceSource(dispatcher),
    leave: new PayrollLeaveSource(dispatcher),
    organization: new PayrollOrganizationSource(dispatcher),
    // Statutory rules by the legal entity's country. Jordan is the only pack: it applies to JO
    // entities paying in JOD and returns nothing for every other country (ADR-0067). It reads the
    // employee's recorded statutory profile from the run's snapshot; with none recorded it grants
    // only the personal exemption and treats the employee as private-sector, which can
    // over-withhold but never under-withhold (see the pack's README).
    countryRules: jordanCountryRules(),
    // The pack's own parser checks a profile before Payroll stores it, and reads it back.
    statutoryProfiles: { JO: parseJordanProfile },
    clock: systemClock,
    // Who "me" is for the employee portal's payslips, from the verified membership only.
    audience: new PayrollAudienceDirectory(dispatcher),
    // The employee details printed on a payslip document, each from the module that owns it.
    payslipHeader: new PayslipHeaderSource(dispatcher),
    // Loans and advances being repaid, from Loans' published terms (8 Dec 2026).
    loans: new PayrollLoanSource(dispatcher),
  });
