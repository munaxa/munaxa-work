/**
 * Who "me" is, for a person reading their own record (the Munaxa Work app's profile).
 *
 * Resolved on the server from the authenticated membership (membership → primary employment →
 * person), never from anything a caller sends. Every failure is "nobody": an outage shows an empty
 * profile rather than somebody else's address.
 */
export interface PeopleAudiencePort {
  ownPerson(): Promise<string | undefined>;
  /**
   * My job as Employment keeps it (owner, 28 Dec 2026): grade, contract type, joining date. Absent
   * where the composition has no Employment; `undefined` on any failure.
   */
  ownJob?(): Promise<OwnJobView | undefined>;
}

/** What the Work app shows under "My job". Names and codes only, never an identifier. */
export interface OwnJobView {
  /** The grade's name in both languages, when HR gave one. */
  readonly grade?: Readonly<{ en: string; ar: string }>;
  /** `indefinite` or `fixed-term`, from the contract in force today. */
  readonly contractTypeCode?: string;
  /** The first day this person ever worked here (a rehire keeps it). */
  readonly joinedOn: string;
}

/** For a composition without Identity: nobody is "me", so nobody reads a profile this way. */
export const noPeopleAudience: PeopleAudiencePort = {
  ownPerson: () => Promise.resolve(undefined),
};
