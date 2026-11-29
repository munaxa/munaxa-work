/**
 * Where to reach one workforce user in the tenant in context, for the one purpose of delivering a
 * notification to them (H-6).
 *
 * The answer is the member's *business* email from their profile in this tenant and the language
 * they chose there. Nothing else: no name, no phone, no other tenant. A person with no business
 * email, or no active membership here, has no address, and that is an answer rather than an error:
 * the caller records "not delivered" instead of guessing an address.
 */
export interface NotificationAddress {
  readonly email: string;
  /** The member's preferred language tag, `en` or `ar` today. Absent when none was chosen. */
  readonly language?: string;
}

export interface NotificationAddressBook {
  addressOf(workforceUserId: string): Promise<NotificationAddress | undefined>;
}
