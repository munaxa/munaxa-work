/**
 * Loans' permissions (owner, 8 Dec 2026: "HR records loans, payroll deducts").
 *
 * - `loans.loan.read` — every loan and its balance. HR, and Payroll's own grant when a run asks
 *   what is being repaid.
 * - `loans.loan.manage` — recording a loan or advance, and cancelling one recorded by mistake.
 * - `loans.loan.read-own` — the employee's own loans, balance and schedule, and nobody else's.
 */
export const LoansPermissions = {
  read: 'loans.loan.read',
  manage: 'loans.loan.manage',
  readOwn: 'loans.loan.read-own',
} as const;

export type LoansPermission = (typeof LoansPermissions)[keyof typeof LoansPermissions];

export const ALL_LOANS_PERMISSIONS: readonly string[] = Object.values(LoansPermissions);
