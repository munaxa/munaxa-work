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
import type { PushSender } from '../notifications/push-sender.js';
import type { PushTemplateKey } from '../notifications/push-templates.js';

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

export interface LeavePayload {
  readonly employmentId?: unknown;
  readonly fromDate?: unknown;
  /** The approval step now waiting, on a rule with named steps. Absent: the older behaviour. */
  readonly awaiting?: unknown;
  /** False when the rule needs no approval: the request is approved as it is sent. */
  readonly needsApproval?: unknown;
  /** On a claim: 'overtime', 'expense' or 'remote_work', so the push names it. Absent on older events. */
  readonly kind?: unknown;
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
const APPROVED = 'leave.request.approved';
const REJECTED = 'leave.request.rejected';
const CLAIM_SUBMITTED = 'leave.claim.submitted';
const CLAIM_STEP_APPROVED = 'leave.claim.step-approved';
const CLAIM_APPROVED = 'leave.claim.approved';
const CLAIM_REJECTED = 'leave.claim.rejected';
const TEMPLATES = [
  SUBMITTED,
  STEP_APPROVED,
  APPROVED,
  REJECTED,
  CLAIM_SUBMITTED,
  CLAIM_STEP_APPROVED,
  CLAIM_APPROVED,
  CLAIM_REJECTED,
];

/** One person to tell: by email (the older templates) and/or by push (ADR-0089). */
export interface Delivery {
  readonly to: 'manager' | 'employee';
  readonly email?: string;
  readonly push: PushTemplateKey;
}

/**
 * Who is told what, per event (owner request, 5 Dec 2026).
 *
 * - Submitted: the line manager, when their step is the one waiting ("waiting for your approval");
 *   the employee ("received").
 * - A step passed: the line manager when the step now waiting is theirs; the employee ("moved on").
 * - Approved or rejected: the employee.
 *
 * Emails stay exactly as E14 sent them. HR and the company doctor see their turn on their own
 * queue and are not pushed to: their step names a role, not a person.
 */
const OUTCOMES: Readonly<Record<string, Delivery>> = {
  [APPROVED]: { to: 'employee', email: APPROVED, push: 'leave.approved' },
  [REJECTED]: { to: 'employee', email: REJECTED, push: 'leave.rejected' },
  [CLAIM_APPROVED]: { to: 'employee', push: 'claim.approved' },
  [CLAIM_REJECTED]: { to: 'employee', push: 'claim.rejected' },
};

/** What the employee is told while the request is still on its way. */
const PROGRESS: Readonly<Record<string, PushTemplateKey>> = {
  [SUBMITTED]: 'leave.received',
  [CLAIM_SUBMITTED]: 'claim.received',
  [STEP_APPROVED]: 'leave.next-step',
  [CLAIM_STEP_APPROVED]: 'claim.next-step',
};

const SUBMISSIONS: ReadonlySet<string> = new Set([SUBMITTED, CLAIM_SUBMITTED]);

/** The line manager, when the step now waiting is theirs (or the rule names no steps). */
const managerDeliveries = (eventName: string, payload: LeavePayload): readonly Delivery[] => {
  const managerStep =
    payload.awaiting === 'line_manager' ||
    (payload.awaiting === undefined && SUBMISSIONS.has(eventName));
  if (!managerStep) return [];
  return eventName.startsWith('leave.claim.')
    ? [{ to: 'manager', push: 'claim.waiting' }]
    : [{ to: 'manager', email: SUBMITTED, push: 'leave.waiting' }];
};

/**
 * A claim's push names its kind (owner, 8 Dec 2026): `claim.waiting` becomes `overtime.waiting` or
 * `expense.waiting`. An event without a known kind (raised before this) keeps the generic text.
 */
const named = (delivery: Delivery, kind: unknown): Delivery => {
  if (
    !delivery.push.startsWith('claim.') ||
    (kind !== 'overtime' && kind !== 'expense' && kind !== 'remote_work')
  ) {
    return delivery;
  }
  return { ...delivery, push: delivery.push.replace(/^claim\./u, `${kind}.`) as PushTemplateKey };
};

export const deliveriesFor = (eventName: string, payload: LeavePayload): readonly Delivery[] => {
  const outcome = OUTCOMES[eventName];
  if (outcome !== undefined) return [named(outcome, payload.kind)];
  const progress = PROGRESS[eventName];
  // Approved as it was sent: the approval that follows is the only news, and nobody is asked.
  if (progress === undefined || payload.needsApproval === false) return [];
  const all: readonly Delivery[] = [
    ...managerDeliveries(eventName, payload),
    { to: 'employee', push: progress },
  ];
  return all.map((delivery) => named(delivery, payload.kind));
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
    private readonly push?: Pick<PushSender, 'toPerson'>,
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
    if (this.mail === undefined && this.push === undefined) return;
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

  private async notify(event: DomainEvent): Promise<void> {
    const payload = event.payload as LeavePayload;
    if (typeof payload.employmentId !== 'string') return;
    const employmentId = payload.employmentId;
    for (const delivery of deliveriesFor(event.eventName, payload)) {
      const job =
        delivery.to === 'employee'
          ? employmentId
          : await this.managerOf(employmentId, payload.fromDate);
      if (job === undefined) {
        this.log('no-recipient', event.eventName, event.correlationId);
        continue;
      }
      await this.deliver(event, job, delivery);
    }
  }

  private async deliver(event: DomainEvent, job: string, delivery: Delivery): Promise<void> {
    const sendsEmail = delivery.email !== undefined && this.mail !== undefined;
    for (const holder of await this.holdersOf(job)) {
      if (this.push !== undefined) {
        await this.push.toPerson(holder.workforceUserId, delivery.push, event.correlationId);
      }
      if (!sendsEmail || delivery.email === undefined) continue;
      const address =
        (await this.addresses.addressOf(holder.workforceUserId)) ??
        (await this.recordAddressOf(job));
      if (address === undefined) {
        this.log('no-address', event.eventName, event.correlationId);
        continue;
      }
      await this.send(event, address, delivery.email);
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
    }>([EMPLOYMENT_READ], 'telling the line manager that a request waits for them', {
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
      'finding who signs in for the job a leave notification is addressed to',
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
