import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';

/**
 * How an email leaves the process (H-6). One method, so a deployment can choose Amazon SES, the
 * log, or nothing, and the code that decides *what* to say never learns which.
 */
export interface EmailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  /** Echoed into provider tags and logs so one delivery can be traced end to end. */
  readonly correlationId: string;
  readonly templateKey: string;
}

export type EmailOutcome =
  | { readonly delivered: true; readonly providerMessageId?: string }
  | { readonly delivered: false; readonly error: string };

export interface EmailTransport {
  readonly name: string;
  send(message: EmailMessage): Promise<EmailOutcome>;
}

/** The logger shape the transports and the notification port need; pino's satisfies it. */
export interface IntegrationLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** A tag value SES accepts: letters, digits, `_`, `-`, `.`, at most 256. */
const tagValue = (value: string): string => value.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 256);

/**
 * Amazon SES, API v2, with the credentials the SDK finds itself: on ECS, the task role. No key is
 * read from the environment here, and none should be: an access key in a container is a key that
 * outlives the container.
 */
export class SesEmailTransport implements EmailTransport {
  public readonly name = 'ses';

  public constructor(
    private readonly client: Pick<SESv2Client, 'send'>,
    private readonly from: string,
    private readonly configurationSet?: string,
  ) {}

  public async send(message: EmailMessage): Promise<EmailOutcome> {
    try {
      const answer = await this.client.send(
        new SendEmailCommand({
          FromEmailAddress: this.from,
          Destination: { ToAddresses: [message.to] },
          Content: {
            Simple: {
              Subject: { Data: message.subject, Charset: 'UTF-8' },
              Body: { Text: { Data: message.text, Charset: 'UTF-8' } },
            },
          },
          EmailTags: [
            { Name: 'template', Value: tagValue(message.templateKey) },
            { Name: 'correlation', Value: tagValue(message.correlationId) },
          ],
          ...(this.configurationSet === undefined
            ? {}
            : { ConfigurationSetName: this.configurationSet }),
        }),
      );
      return {
        delivered: true,
        ...(answer.MessageId === undefined ? {} : { providerMessageId: answer.MessageId }),
      };
    } catch (error: unknown) {
      // The provider's error name only. Its message can echo the recipient's address back.
      const name = error instanceof Error ? error.name : 'UnknownError';
      return { delivered: false, error: name };
    }
  }
}

/**
 * Writes the message to the log instead of sending it. For a developer machine only; the
 * environment refuses it in production, where it would put people's mail into the logs.
 */
export class LoggingEmailTransport implements EmailTransport {
  public readonly name = 'log';

  public constructor(private readonly logger: IntegrationLogger) {}

  public send(message: EmailMessage): Promise<EmailOutcome> {
    this.logger.info(
      {
        to: message.to,
        subject: message.subject,
        text: message.text,
        templateKey: message.templateKey,
        correlationId: message.correlationId,
      },
      'notification email (logging transport, not sent)',
    );
    return Promise.resolve({ delivered: true });
  }
}

export const sesClientFor = (region: string | undefined): SESv2Client =>
  new SESv2Client(region === undefined ? {} : { region });
