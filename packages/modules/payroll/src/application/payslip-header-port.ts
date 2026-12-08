/**
 * The employee details printed on a payslip document (owner, 8 Dec 2026), as a port: the API app
 * implements it by asking the modules that own each detail. In its own file so the dependencies
 * and the queries can both name it without importing each other.
 */

export type Bilingual = Readonly<Record<string, string>>;

export interface PayslipHeader {
  readonly companyName?: Bilingual;
  readonly employmentNumber?: string;
  readonly employeeName?: Bilingual;
  readonly hireDate?: string;
  readonly department?: Bilingual;
  readonly position?: Bilingual;
  /** The work site clock-ins are checked against; absent when none is set. */
  readonly workSite?: string;
  /** True when the person works remotely (no site). */
  readonly remote?: boolean;
  /** Days in the pay month with time worked, from Attendance. */
  readonly attendedDays?: number;
}

export interface PayslipHeaderRequest {
  readonly employmentId: string;
  readonly legalEntityId: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  /** Earning codes on the payslip whose names are wanted. */
  readonly componentCodes: readonly string[];
}

export interface PayslipHeaderAnswer {
  readonly header: PayslipHeader;
  /** Pay component names by code, as Compensation names them. */
  readonly componentNames: Readonly<Record<string, Bilingual>>;
}

export interface PayslipHeaderPort {
  headerFor(request: PayslipHeaderRequest): Promise<PayslipHeaderAnswer>;
}
