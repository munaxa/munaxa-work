/** What the frame knows about the person, read once on the server by the root layout. */
export interface ShellSession {
  readonly signedIn: boolean;
  readonly displayName?: { readonly en?: string; readonly ar?: string };
  readonly organizationName?: { readonly en?: string; readonly ar?: string };
  /** The person's Work permissions, or nothing when the API did not say. */
  readonly grants?: readonly string[];
  /** Where signing out lands: the sign-in page, or this portal's home. */
  readonly signOutDestination: string;
}
