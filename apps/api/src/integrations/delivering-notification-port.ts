import type { NotificationPort, NotificationRequest } from '@work/kernel';
import type { NotificationAddressBook } from '@work/identity';

import type { EmailTransport, IntegrationLogger } from './email-transport.js';
import { renderNotification } from './notification-templates.js';

/**
 * Notifications that are actually delivered, by email (H-6).
 *
 * For each recipient: find their business address in the tenant in context, render the template in
 * their language, hand it to the transport, and log the outcome by identifier and template only.
 * The address and the content never reach the log.
 *
 * **At most once, and never in the caller's way.** A delivery failure is logged, not thrown: the
 * business action that raised the notification has already committed and must not be reported as
 * failed because an email bounced. A repeated `idempotencyKey` is suppressed in this process, on
 * top of whatever claim the caller made in its own database (the Workflow reminder makes one).
 *
 * **Only for callers that notify after their transaction commits.** The Workflow reminder does.
 * Learning and Performance raise their intents *inside* a transaction, so they stay on the
 * recording port: an email sent from there would be sent even when the transaction then rolls
 * back. They need a transactional outbox first; see the H-6 report.
 */
export class DeliveringNotificationPort implements NotificationPort {
  readonly #seen = new Set<string>();

  public constructor(
    private readonly addresses: NotificationAddressBook,
    private readonly transport: EmailTransport,
    private readonly logger: IntegrationLogger,
    private readonly publicUrl: string | undefined,
    private readonly rememberedKeys = 10_000,
  ) {}

  public async notify(request: NotificationRequest): Promise<void> {
    if (this.#isRepeat(request.idempotencyKey)) {
      this.#log('suppressed-repeat', request);
      return;
    }

    for (const recipient of request.recipients) {
      try {
        await this.#deliverTo(recipient.userId, request);
      } catch (error: unknown) {
        this.logger.warn(
          {
            outcome: 'failed',
            templateKey: request.templateKey,
            recipient: recipient.userId,
            correlationId: request.correlationId,
            error: error instanceof Error ? error.name : 'UnknownError',
          },
          'notification not delivered',
        );
      }
    }
  }

  async #deliverTo(workforceUserId: string, request: NotificationRequest): Promise<void> {
    const address = await this.addresses.addressOf(workforceUserId);
    if (address === undefined) {
      this.#log('no-address', request, workforceUserId);
      return;
    }

    const rendered = renderNotification(request.templateKey, address.language, this.publicUrl);
    if (rendered === undefined) {
      this.#log('no-template', request, workforceUserId);
      return;
    }

    const outcome = await this.transport.send({
      to: address.email,
      subject: rendered.subject,
      text: rendered.text,
      correlationId: request.correlationId,
      templateKey: request.templateKey,
    });

    if (outcome.delivered) {
      this.#log('delivered', request, workforceUserId, {
        transport: this.transport.name,
        ...(outcome.providerMessageId === undefined
          ? {}
          : { providerMessageId: outcome.providerMessageId }),
      });
    } else {
      this.logger.warn(
        {
          outcome: 'failed',
          transport: this.transport.name,
          templateKey: request.templateKey,
          recipient: workforceUserId,
          correlationId: request.correlationId,
          error: outcome.error,
        },
        'notification not delivered',
      );
    }
  }

  #isRepeat(key: string | undefined): boolean {
    if (key === undefined) return false;
    if (this.#seen.has(key)) return true;
    this.#seen.add(key);
    // Bounded: the oldest key is forgotten first. The caller's own database claim is the durable
    // guard; this one only stops a duplicate dispatch inside one process.
    if (this.#seen.size > this.rememberedKeys) {
      const oldest = this.#seen.values().next();
      if (oldest.done !== true) this.#seen.delete(oldest.value);
    }
    return false;
  }

  #log(
    outcome: string,
    request: NotificationRequest,
    recipient?: string,
    extra: Record<string, unknown> = {},
  ): void {
    this.logger.info(
      {
        outcome,
        templateKey: request.templateKey,
        correlationId: request.correlationId,
        ...(recipient === undefined ? {} : { recipient }),
        ...extra,
      },
      'notification',
    );
  }
}
