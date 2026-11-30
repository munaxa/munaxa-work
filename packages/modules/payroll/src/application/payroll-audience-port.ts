/**
 * Who "me" is, for the employee's own payslips.
 *
 * Resolved on the server from the authenticated membership, never from anything a caller sends,
 * and every failure is "nobody": an outage shows an empty list rather than somebody else's pay.
 */
export interface PayrollAudiencePort {
  ownEmployment(): Promise<string | undefined>;
}

/** For a composition without Identity: nobody is "me", so nobody sees a payslip this way. */
export const noPayrollAudience: PayrollAudiencePort = {
  ownEmployment: () => Promise.resolve(undefined),
};
