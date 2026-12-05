import { S3Client } from '@aws-sdk/client-s3';
import type { SendEmailCommand } from '@aws-sdk/client-sesv2';
import { loadEnvironment } from '@work/config';
import { storageUnavailable } from '@work/documents';
import type { NotificationAddress, NotificationAddressBook } from '@work/identity';
import { RecordingNotificationPort, type NotificationRequest, type UnitOfWork } from '@work/kernel';
import { describe, expect, it } from 'vitest';

import { DeliveringNotificationPort } from './delivering-notification-port.js';
import {
  SesEmailTransport,
  type EmailMessage,
  type EmailOutcome,
  type EmailTransport,
  type IntegrationLogger,
} from './email-transport.js';
import { integrationsFor } from './integrations.js';
import { renderNotification } from './notification-templates.js';
import { S3DocumentStorage } from './s3-document-storage.js';

const TENANT = '01920000-0000-7000-8000-00000000aaaa';
const OTHER = '01920000-0000-7000-8000-00000000bbbb';

class CapturingLogger implements IntegrationLogger {
  public readonly lines: { level: string; fields: Record<string, unknown>; message: string }[] = [];
  public info(fields: Record<string, unknown>, message: string): void {
    this.lines.push({ level: 'info', fields, message });
  }
  public warn(fields: Record<string, unknown>, message: string): void {
    this.lines.push({ level: 'warn', fields, message });
  }
  public outcomes(): unknown[] {
    return this.lines.map((line) => line.fields['outcome']);
  }
}

class CapturingTransport implements EmailTransport {
  public readonly name = 'capturing';
  public readonly sent: EmailMessage[] = [];
  public answer: EmailOutcome = { delivered: true, providerMessageId: 'm-1' };
  public send(message: EmailMessage): Promise<EmailOutcome> {
    this.sent.push(message);
    return Promise.resolve(this.answer);
  }
}

const book = (entries: Record<string, NotificationAddress>): NotificationAddressBook => ({
  addressOf: (user) => Promise.resolve(entries[user]),
});

const reminder = (userId: string, idempotencyKey?: string): NotificationRequest => ({
  templateKey: 'workflow.step.reminder',
  recipients: [{ userId }],
  variables: { instanceId: 'i-1', stepId: 's-1' },
  correlationId: 'corr-1',
  ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
});

describe('DeliveringNotificationPort (H-6)', () => {
  const setup = (entries: Record<string, NotificationAddress> = {}) => {
    const transport = new CapturingTransport();
    const logger = new CapturingLogger();
    const port = new DeliveringNotificationPort(
      book(entries),
      transport,
      logger,
      'https://work.test.munaxa.com',
    );
    return { transport, logger, port };
  };

  it('emails the approver at their business address, in their language, with the link', async () => {
    const { transport, logger, port } = setup({
      omar: { email: 'omar@nour.example', language: 'ar' },
    });

    await port.notify(reminder('omar'));

    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0]).toMatchObject({
      to: 'omar@nour.example',
      templateKey: 'workflow.step.reminder',
      correlationId: 'corr-1',
    });
    expect(transport.sent[0]?.subject).toContain('Munaxa Work');
    expect(transport.sent[0]?.text).toContain('https://work.test.munaxa.com/approvals');
    expect(transport.sent[0]?.text).toMatch(/[؀-ۿ]/);
    expect(logger.outcomes()).toEqual(['delivered']);
  });

  it('never writes the address or the content to the log', async () => {
    const { logger, port } = setup({ omar: { email: 'omar@nour.example' } });

    await port.notify(reminder('omar'));

    const logged = JSON.stringify(logger.lines);
    expect(logged).not.toContain('omar@nour.example');
    expect(logged).not.toContain('approvals');
  });

  it('records "no address" rather than guessing one', async () => {
    const { transport, logger, port } = setup();

    await port.notify(reminder('sara'));

    expect(transport.sent).toHaveLength(0);
    expect(logger.outcomes()).toEqual(['no-address']);
  });

  it('sends nothing for a template nobody wrote', async () => {
    const { transport, logger, port } = setup({ omar: { email: 'omar@nour.example' } });

    await port.notify({ ...reminder('omar'), templateKey: 'leave.entitlement.granted' });

    expect(transport.sent).toHaveLength(0);
    expect(logger.outcomes()).toEqual(['no-template']);
  });

  it('suppresses a repeated idempotency key', async () => {
    const { transport, logger, port } = setup({ omar: { email: 'omar@nour.example' } });

    await port.notify(reminder('omar', 'step-1:reminded'));
    await port.notify(reminder('omar', 'step-1:reminded'));

    expect(transport.sent).toHaveLength(1);
    expect(logger.outcomes()).toEqual(['delivered', 'suppressed-repeat']);
  });

  it('logs a provider failure and does not throw into the caller', async () => {
    const { transport, logger, port } = setup({ omar: { email: 'omar@nour.example' } });
    transport.answer = { delivered: false, error: 'MessageRejected' };

    await expect(port.notify(reminder('omar'))).resolves.toBeUndefined();
    expect(logger.lines[0]).toMatchObject({
      level: 'warn',
      fields: { outcome: 'failed', error: 'MessageRejected' },
    });
  });

  it('logs an address-book failure and does not throw into the caller', async () => {
    const logger = new CapturingLogger();
    const port = new DeliveringNotificationPort(
      { addressOf: () => Promise.reject(new Error('database down')) },
      new CapturingTransport(),
      logger,
      undefined,
    );

    await expect(port.notify(reminder('omar'))).resolves.toBeUndefined();
    expect(logger.outcomes()).toEqual(['failed']);
  });
});

describe('notification templates', () => {
  it('renders English by default and names no link without WORK_PUBLIC_URL', () => {
    const rendered = renderNotification('workflow.step.reminder', undefined, undefined);

    expect(rendered?.subject).toBe('An approval is waiting for you in Munaxa Work');
    expect(rendered?.text).not.toContain('http');
  });

  it('carries no business content: no ids, names or reasons', () => {
    const rendered = renderNotification('workflow.step.reminder', 'en', 'https://work.munaxa.com');

    expect(rendered?.text).not.toMatch(/i-1|s-1|leave|salary/i);
  });
});

describe('SesEmailTransport', () => {
  it('sends a plain-text UTF-8 message with tags, from the configured sender', async () => {
    const commands: SendEmailCommand[] = [];
    const transport = new SesEmailTransport(
      {
        send: (command: SendEmailCommand) => {
          commands.push(command);
          return Promise.resolve({ MessageId: 'ses-1', $metadata: {} });
        },
      } as never,
      'Munaxa Work <no-reply@munaxa.com>',
      'work-events',
    );

    const outcome = await transport.send({
      to: 'omar@nour.example',
      subject: 'S',
      text: 'T',
      correlationId: 'corr/1',
      templateKey: 'workflow.step.reminder',
    });

    expect(outcome).toEqual({ delivered: true, providerMessageId: 'ses-1' });
    expect(commands[0]?.input).toMatchObject({
      FromEmailAddress: 'Munaxa Work <no-reply@munaxa.com>',
      Destination: { ToAddresses: ['omar@nour.example'] },
      ConfigurationSetName: 'work-events',
      EmailTags: [
        { Name: 'template', Value: 'workflow.step.reminder' },
        { Name: 'correlation', Value: 'corr_1' },
      ],
    });
  });

  it('reports the provider error by name only', async () => {
    const failure = Object.assign(new Error('Email address is not verified: omar@nour.example'), {
      name: 'MessageRejected',
    });
    const transport = new SesEmailTransport(
      { send: () => Promise.reject(failure) } as never,
      'no-reply@munaxa.com',
    );

    await expect(
      transport.send({
        to: 'x@y.z',
        subject: 's',
        text: 't',
        correlationId: 'c',
        templateKey: 'k',
      }),
    ).resolves.toEqual({ delivered: false, error: 'MessageRejected' });
  });
});

describe('S3DocumentStorage (H-6)', () => {
  const client = new S3Client({
    region: 'eu-central-1',
    credentials: { accessKeyId: 'AKIAEXAMPLEEXAMPLE00', secretAccessKey: 'example/secret/key' },
  });
  const storage = (tenant = TENANT, kmsKeyId?: string) =>
    new S3DocumentStorage(client, {
      bucket: 'munaxa-nonprod-work-documents',
      maxUploadBytes: 1_048_576,
      tenantId: () => tenant,
      newId: () => '01930000-0000-7000-8000-000000000001',
      ...(kmsKeyId === undefined ? {} : { kmsKeyId }),
    });

  it('mints a key inside the tenant and a policy fixed to it', async () => {
    const slot = await storage().uploadSlot({ declaredMediaType: 'application/pdf' });

    expect(slot?.storageReference).toBe(
      `tenants/${TENANT}/documents/01930000-0000-7000-8000-000000000001`,
    );
    expect(slot?.url).toContain('munaxa-nonprod-work-documents');
    expect(slot?.fields).toMatchObject({
      key: slot?.storageReference,
      'Content-Type': 'application/pdf',
      'x-amz-server-side-encryption': 'AES256',
    });
    const policy = JSON.parse(
      Buffer.from(slot?.fields['Policy'] ?? '', 'base64').toString('utf8'),
    ) as { conditions: unknown[] };
    expect(policy.conditions).toContainEqual(['content-length-range', 1, 1_048_576]);
    expect(policy.conditions).toContainEqual({ 'Content-Type': 'application/pdf' });
    expect(slot?.expiresInSeconds).toBe(300);
  });

  it('requires the configured KMS key when one is set', async () => {
    const slot = await storage(TENANT, 'alias/munaxa-work-documents').uploadSlot({
      declaredMediaType: 'image/png',
    });

    expect(slot?.fields).toMatchObject({
      'x-amz-server-side-encryption': 'aws:kms',
      'x-amz-server-side-encryption-aws-kms-key-id': 'alias/munaxa-work-documents',
    });
  });

  it('signs a download of the tenant’s own key, as an attachment, for the asked lifetime', async () => {
    const url = await storage().signedUrl({
      storageReference: `tenants/${TENANT}/documents/abc`,
      expiresInSeconds: 60,
    });

    expect(url).toContain(`tenants/${TENANT}/documents/abc`);
    expect(url).toContain('X-Amz-Expires=60');
    expect(url).toContain('response-content-disposition=attachment');
  });

  it('never signs another tenant’s key', async () => {
    await expect(
      storage(OTHER).signedUrl({
        storageReference: `tenants/${TENANT}/documents/abc`,
        expiresInSeconds: 60,
      }),
    ).resolves.toBeUndefined();
  });

  it('never signs a key outside the tenant layout', async () => {
    await expect(
      storage().signedUrl({ storageReference: 'documents/2026/08/8f1c2a', expiresInSeconds: 60 }),
    ).resolves.toBeUndefined();
  });
});

describe('integrationsFor', () => {
  const unitOfWork = {} as UnitOfWork;
  const base = { DATABASE_URL: 'postgresql://work@localhost:5432/work' };

  it('keeps the previous behaviour by default: recorded notifications, no storage', () => {
    const integrations = integrationsFor(loadEnvironment(base), unitOfWork, new CapturingLogger());

    expect(integrations.notifications).toBeInstanceOf(RecordingNotificationPort);
    expect(integrations.documentStorage).toBe(storageUnavailable);
    expect(integrations.push).toBeUndefined();
    expect(integrations.description).toEqual({
      notifications: 'none',
      push: 'none',
      documentStorage: 'none',
    });
  });

  it('delivers through SES and stores in S3 when chosen', () => {
    const integrations = integrationsFor(
      loadEnvironment({
        ...base,
        NOTIFICATIONS_EMAIL_TRANSPORT: 'ses',
        NOTIFICATIONS_EMAIL_FROM: 'no-reply@munaxa.com',
        NOTIFICATIONS_SES_REGION: 'eu-central-1',
        DOCUMENTS_STORAGE: 's3',
        DOCUMENTS_S3_BUCKET: 'munaxa-nonprod-work-documents',
        DOCUMENTS_S3_REGION: 'eu-central-1',
      }),
      unitOfWork,
      new CapturingLogger(),
    );

    expect(integrations.notifications).toBeInstanceOf(DeliveringNotificationPort);
    expect(integrations.documentStorage).toBeInstanceOf(S3DocumentStorage);
    expect(integrations.documentStorage.available).toBe(true);
  });
});
