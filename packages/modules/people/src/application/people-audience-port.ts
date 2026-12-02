/**
 * Who "me" is, for a person reading their own record (the Munaxa Work app's profile).
 *
 * Resolved on the server from the authenticated membership (membership → primary employment →
 * person), never from anything a caller sends. Every failure is "nobody": an outage shows an empty
 * profile rather than somebody else's address.
 */
export interface PeopleAudiencePort {
  ownPerson(): Promise<string | undefined>;
}

/** For a composition without Identity: nobody is "me", so nobody reads a profile this way. */
export const noPeopleAudience: PeopleAudiencePort = {
  ownPerson: () => Promise.resolve(undefined),
};
