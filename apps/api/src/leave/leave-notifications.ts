import type { NotificationAddress, NotificationAddressBook } from '@work/identity';
import {
  runInContext,
  runWithServiceGrant,
  type DomainEvent,
  type EventHandler,
  type HandlerFailure,
  type Query,
  type Result,
  type WorkModule,
} from '@work/kernel';

import type { EmailTransport, IntegrationLogger } from '../integrations/email-transport.js';
import { renderNotification } from '../integrations/notification-templates.js';

/**
 * Leave's emails (new-customer walkthrough E14, 2 Dec 2026): before this, a manager learned of a
 * request only by opening the team screen, and an employee learned of a decision only by looking.
 *
 * - `leave.request.submitted`: the requester's line manager, as Employment has them on the first
 *   day of leave — when the manager's step is first, or the rule names no steps.
 * - `leave.request.step-approved`: the same, when the step now waiting is the line manager's
 *   (for example after the company doctor). HR and the doctor see their turn on their own queue.
 * - `leave.request.approved` and `leave.request.rejected`: the employee who holds the job.
 *
 * **After the request committed, and never in its way.** Event handlers run once the transaction
 * has committed; every failure here is logged and swallowed, so a bounced email never turns a
 * decision into an error. At most once: a lost email is not retried.
 *
 * **No business content.** The templates say that something happened and where to look, never
 * whose leave, which dates or why (the rule `notification-templates.ts` sets). The approver's
 * comment is shown to the employee on their own leave screen, after they have signed in.
 *
 * **Where the address comes from.** The member's business email when one is recorded; otherwise a
 * current email on the person's HR record, which is where HR keeps it (and where an employee login's
 * address had to come from since F5). Reads go through each module's published query under a
 * bounded service grant, so nothing here holds a permission of its own.
 */

/** The email this deployment sends, or nothing when notifications are not delivered. */
export interface LeaveMail {
  readonly transport: EmailTransport;
  readonly publicUrl: string | undefined;
}

export interface Asking {
  ask<TResult>(query: Query): Promise<Result<TResult, HandlerFailure>>;
}

interface LeavePayload {
  readonly employmentId?: unknown;
  readonly fromDate?: unknown;
  /** The approval step now waiting, on a rule with named steps. Absent: the older behaviour. */
  readonly awaiting?: unknown;
}

interface Holder {
  readonly workforceUserId: string;
}

interface ContactLike {
  readonly channel?: unknown;
  readonly value?: unknown;
  readonly isPrimary?: unknown;
  readonly effectiveTo?: unknown;
}

const EMPLOYMENT_READ = 'employment.employment.read';
const LINK_READ = 'identity.employment-link.read';
const PERSON_READ = 'people.person.read';
/** Contacts are their own section of the profile, withheld without this (People's own rule). */
const CONTACT_READ = 'people.contact.read';

const SUBMITTED = 'leave.request.submitted';
const STEP_APPROVED = 'leave.request.step-approved';
const TEMPLATES = [SUBMITTED, STEP_APPROVED, 'leave.request.approved', 'leave.request.rejected'];

/** Whether this event asks the line manager to decide now. */
const forTheManager = (eventName: string, payload: LeavePayload): boolean => {
  if (eventName === SUBMITTED)
    return payload.awaiting === undefined || payload.awaiting === 'line_manager';
  return eventName === STEP_APPROVED && payload.awaiting === 'line_manager';
};

const today = (): string => new Date().toISOString().slice(0, 10);

/** A current email contact; a primary one first. */
export const emailOnRecord = (contacts: readonly ContactLike[]): string | undefined => {
  const now = today();
  const current = contacts.filter(
    (contact) =>
      contact.channel === 'email' &&
      typeof contact.value === 'string' &&
      contact.value.includes('@') &&
      !(typeof contact.effectiveTo === 'string' && contact.effectiveTo.slice(0, 10) < now),
  );
  const chosen = current.find((contact) => contact.isPrimary === true) ?? current[0];
  return typeof chosen?.value === 'string' ? chosen.value.trim() : undefined;
};

export class LeaveNotifier {
  public constructor(
    private readonly dispatcher: Asking,
    private readonly addresses: NotificationAddressBook,
    private readonly mail: LeaveMail | undefined,
    private readonly logger: IntegrationLogger,
  ) {}

  public module(): WorkModule {
    return {
      name: 'leave-notifications',
      eventHandlers: TEMPLATES.map((eventName): EventHandler => ({
        eventName,
        handle: (event) => this.handle(event),
      })),
    };
  }

  private async handle(event: DomainEvent): Promise<void> {
    if (this.mail === undefined) return;
    try {
      await runInContext(
        { tenantId: event.tenantId, correlationId: event.correlationId, actor: event.actor },
        () => this.notify(event),
      );
    } catch (error: unknown) {
      this.log('failed', event.eventName, event.correlationId, {
        error: error instanceof Error ? error.name : 'UnknownError',
      });
    }
  }

  /** Whose job the email goes to: the manager's when it is their turn, else the employee's. */
  private async recipientOf(
    eventName: string,
    payload: LeavePayload & { readonly employmentId: string },
  ): Promise<string | undefined> {
    if (eventName !== SUBMITTED && eventName !== STEP_APPROVED) return payload.employmentId;
    return this.managerOf(payload.employmentId, payload.fromDate);
  }

  private async notify(event: DomainEvent): Promise<void> {
    const payload = event.payload as LeavePayload;
    if (typeof payload.employmentId !== 'string') return;
    const toManager = event.eventName === SUBMITTED || event.eventName === STEP_APPROVED;
    if (toManager && !forTheManager(event.eventName, payload)) return;
    const recipientJob = await this.recipientOf(event.eventName, {
      ...payload,
      employmentId: payload.employmentId,
    });
    if (recipientJob === undefined) {
      this.log('no-recipient', event.eventName, event.correlationId);
      return;
    }
    for (const holder of await this.holdersOf(recipientJob)) {
      const address =
        (await this.addresses.addressOf(holder.workforceUserId)) ??
        (await this.recordAddressOf(recipientJob));
      if (address === undefined) {
        this.log('no-address', event.eventName, event.correlationId);
        continue;
      }
      await this.send(event, address, toManager ? SUBMITTED : event.eventName);
    }
  }

  private async send(
    event: DomainEvent,
    address: NotificationAddress,
    template: string,
  ): Promise<void> {
    const mail = this.mail;
    const rendered = renderNotification(template, address.language, mail?.publicUrl);
    if (mail === undefined || rendered === undefined) return;
    const outcome = await mail.transport.send({
      to: address.email,
      subject: rendered.subject,
      text: rendered.text,
      correlationId: event.correlationId,
      templateKey: template,
    });
    this.log(outcome.delivered ? 'delivered' : 'failed', event.eventName, event.correlationId, {
      transport: mail.transport.name,
    });
  }

  /** The line manager in force on the first day of leave, by employment. */
  private async managerOf(employmentId: string, fromDate: unknown): Promise<string | undefined> {
    const asOf = typeof fromDate === 'string' ? new Date(`${fromDate}T00:00:00.000Z`) : new Date();
    const found = await this.granted<{
      readonly employment?: { readonly managerEmploymentId?: unknown };
    }>([EMPLOYMENT_READ], 'emailing the line manager that a leave request waits for them', {
      queryName: 'employment.read-employment',
      employmentId,
      asOf,
    });
    const manager = found?.employment?.managerEmploymentId;
    return typeof manager === 'string' ? manager : undefined;
  }

  private async holdersOf(employmentId: string): Promise<readonly Holder[]> {
    const found = await this.granted<readonly Holder[]>(
      [LINK_READ],
      'finding who signs in for the job a leave email is addressed to',
      { queryName: 'identity.active-memberships-for-employment', employmentId },
    );
    return (found ?? []).filter((holder) => typeof holder.workforceUserId === 'string');
  }

  /** A current email on the HR record of the person who holds the job. */
  private async recordAddressOf(employmentId: string): Promise<NotificationAddress | undefined> {
    const job = await this.granted<{ readonly employment?: { readonly personId?: unknown } }>(
      [EMPLOYMENT_READ],
      'finding the person a leave email is addressed to',
      { queryName: 'employment.read-employment', employmentId },
    );
    const personId = job?.employment?.personId;
    if (typeof personId !== 'string') return undefined;
    const profile = await this.granted<{ readonly contacts?: readonly ContactLike[] }>(
      [PERSON_READ, CONTACT_READ],
      'finding the email address on the HR record for a leave email',
      { queryName: 'people.read-profile', personId },
    );
    const email = emailOnRecord(profile?.contacts ?? []);
    return email === undefined ? undefined : { email };
  }

  /** One read under one grant; a refusal or an outage is `undefined`. */
  private async granted<TResult>(
    permits: readonly string[],
    reason: string,
    query: Query & Record<string, unknown>,
  ): Promise<TResult | undefined> {
    const result = await runWithServiceGrant(
      { module: 'leave', operation: 'leave.notify', permits: [...permits], reason },
      () => this.dispatcher.ask<TResult>(query),
    );
    return result.ok ? result.value : undefined;
  }

  private log(
    outcome: string,
    templateKey: string,
    correlationId: string,
    extra: Record<string, unknown> = {},
  ): void {
    // Identifiers and outcome only: never the address, the person or the content.
    this.logger.info({ outcome, templateKey, correlationId, ...extra }, 'leave notification');
  }
}
