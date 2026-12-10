/**
 * Who "me" is, for an employee's own attendance (the Munaxa Work mobile app and the portals).
 *
 * Resolved on the server from the authenticated membership, never from anything a caller sends,
 * and every failure is "nobody": an outage refuses the punch and shows no days rather than
 * recording time against, or showing the times of, somebody else.
 */
export interface AttendanceAudiencePort {
  ownEmployment(): Promise<string | undefined>;
  /**
   * The same, but telling "could not find out" (`null`) apart from "has no employment"
   * (`undefined`), for a check that must fail closed: deciding a correction never happens on the
   * decider's own day, so an Identity outage refuses the decision instead of allowing it (security
   * review L-2, 10 Dec 2026). Absent where the composition has no way to fail.
   */
  ownEmploymentChecked?(): Promise<string | null | undefined>;
}

/** The caller's own employment for a fail-closed check: `null` when it could not be read. */
export const ownEmploymentForCheck = (
  audience: AttendanceAudiencePort | undefined,
): Promise<string | null | undefined> =>
  audience?.ownEmploymentChecked?.() ?? (audience ?? noAttendanceAudience).ownEmployment();

/** For a composition without Identity: nobody is "me", so nobody punches or reads this way. */
export const noAttendanceAudience: AttendanceAudiencePort = {
  ownEmployment: () => Promise.resolve(undefined),
};
