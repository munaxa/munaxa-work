/** What the frame knows about the person, read once on the server by the root layout. */
export interface ShellSession {
  readonly signedIn: boolean;
  readonly displayName?: { readonly en?: string; readonly ar?: string };
  readonly organizationName?: { readonly en?: string; readonly ar?: string };
  /** The person's Work permissions, or nothing when the API did not say. */
  readonly grants?: readonly string[];
  /** The rail's counts, each only where the person can read the figure behind it. */
  readonly counts?: RailCounts;
  /** Where signing out lands: the sign-in page, or this portal's home. */
  readonly signOutDestination: string;
  /**
   * Whether the person's account belongs to more than one organisation, as Identity counted it.
   * False hides "Switch organisation" (owner, 31 Dec 2026: no use with only one); absent keeps it.
   */
  readonly severalOrganisations?: boolean;
}

/** "Switch organisation" is offered unless Identity said there is nothing to switch to. */
export const offersOrganisationSwitch = (session: ShellSession): boolean =>
  session.severalOrganisations !== false;

/** Decisions waiting for the person, attendance exceptions open today, leave waiting for an answer. */
export interface RailCounts {
  readonly approvals?: number;
  readonly attendance?: number;
  readonly leave?: number;
}
