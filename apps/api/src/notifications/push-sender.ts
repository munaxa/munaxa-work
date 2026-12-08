import type { IntegrationLogger } from '../integrations/email-transport.js';

import type { PushTarget } from './push-devices.js';
import { renderPush, type PushTemplateKey } from './push-templates.js';
import type { PushMessage, PushTransport } from './push-transport.js';

/** What one phone is shown, in that phone's language. */
export type PushContent = Pick<PushMessage, 'title' | 'body' | 'screen'>;

/** Phones told at once when one message goes to many (an announcement). */
const PHONES_AT_ONCE = 50;

/** Where the phones of a workforce user are found, and how a dead token is forgotten. */
export interface PushDevices {
  targetsOf(workforceUserId: string): Promise<readonly PushTarget[]>;
  drop(token: string): Promise<void>;
}

/**
 * Sends one push template to every phone of one person, in the tenant in context (ADR-0089).
 *
 * Never in the caller's way: every failure is logged by outcome, template and correlation only
 * (never the token, the person or the text) and swallowed. At most once: a lost push is not
 * retried. A token Firebase calls unregistered is deleted, so a phone that removed the app stops
 * being tried.
 */
export class PushSender {
  public constructor(
    private readonly devices: PushDevices,
    private readonly transport: PushTransport,
    private readonly logger: IntegrationLogger,
  ) {}

  public async toPerson(
    workforceUserId: string,
    key: PushTemplateKey,
    correlationId: string,
  ): Promise<void> {
    let targets: readonly PushTarget[];
    try {
      targets = await this.devices.targetsOf(workforceUserId);
    } catch (error: unknown) {
      this.log('failed', key, correlationId, { stage: 'devices', error: nameOf(error) });
      return;
    }
    if (targets.length === 0) {
      this.log('no-phone', key, correlationId);
      return;
    }
    // Every phone at once, so a slow Firebase holds the request that raised the event for one
    // timeout, not one per phone (security review of work#113, L-3).
    await Promise.all(
      targets.map((target) =>
        this.toPhone(target, key, renderPush(key, target.language), correlationId),
      ),
    );
  }

  /**
   * One message to many phones already found (an announcement, ADR-0097), a batch at a time so a
   * company-wide send does not open hundreds of connections at once. The log names the template
   * only, never the text.
   */
  public async toPhones(
    targets: readonly PushTarget[],
    templateKey: string,
    content: (language: string | undefined) => PushContent,
    correlationId: string,
  ): Promise<void> {
    for (let start = 0; start < targets.length; start += PHONES_AT_ONCE) {
      await Promise.all(
        targets
          .slice(start, start + PHONES_AT_ONCE)
          .map((target) =>
            this.toPhone(target, templateKey, content(target.language), correlationId),
          ),
      );
    }
  }

  private async toPhone(
    target: PushTarget,
    key: string,
    text: PushContent,
    correlationId: string,
  ): Promise<void> {
    try {
      const outcome = await this.transport.send({
        token: target.token,
        title: text.title,
        body: text.body,
        screen: text.screen,
        correlationId,
        templateKey: key,
      });
      if (outcome.delivered) {
        this.log('delivered', key, correlationId, { transport: this.transport.name });
      } else if (outcome.unregistered === true) {
        await this.devices.drop(target.token);
        this.log('unregistered', key, correlationId);
      } else {
        this.log('failed', key, correlationId, { error: outcome.error });
      }
    } catch (error: unknown) {
      this.log('failed', key, correlationId, { error: nameOf(error) });
    }
  }

  private log(
    outcome: string,
    templateKey: string,
    correlationId: string,
    extra: Record<string, unknown> = {},
  ): void {
    this.logger.info({ outcome, templateKey, correlationId, ...extra }, 'push notification');
  }
}

const nameOf = (error: unknown): string => (error instanceof Error ? error.name : 'UnknownError');
