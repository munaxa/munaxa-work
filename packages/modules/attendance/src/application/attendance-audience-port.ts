/**
 * Who "me" is, for an employee's own attendance (the Munaxa Work mobile app and the portals).
 *
 * Resolved on the server from the authenticated membership, never from anything a caller sends,
 * and every failure is "nobody": an outage refuses the punch and shows no days rather than
 * recording time against, or showing the times of, somebody else.
 */
export interface AttendanceAudiencePort {
  ownEmployment(): Promise<string | undefined>;
}

/** For a composition without Identity: nobody is "me", so nobody punches or reads this way. */
export const noAttendanceAudience: AttendanceAudiencePort = {
  ownEmployment: () => Promise.resolve(undefined),
};
