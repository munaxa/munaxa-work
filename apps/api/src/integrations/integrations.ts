import { S3Client } from '@aws-sdk/client-s3';
import type { Environment } from '@work/config';
import { storageUnavailable, type StorageAccessPort } from '@work/documents';
import { PostgresNotificationAddressBook, type NotificationAddressBook } from '@work/identity';
import { RecordingNotificationPort, type NotificationPort, type UnitOfWork } from '@work/kernel';

import { DeliveringNotificationPort } from './delivering-notification-port.js';
import {
  LoggingEmailTransport,
  SesEmailTransport,
  sesClientFor,
  type EmailTransport,
  type IntegrationLogger,
} from './email-transport.js';
import { S3DocumentStorage } from './s3-document-storage.js';

/**
 * The outside services this deployment uses, chosen once from the environment (H-6).
 *
 * The defaults are what the product did before: notifications recorded and not delivered, no file
 * storage. A deployment opts in with `NOTIFICATIONS_EMAIL_TRANSPORT=ses` and
 * `DOCUMENTS_STORAGE=s3`, and `loadEnvironment` has already refused a half-configured choice.
 */
export interface Integrations {
  /** For callers that notify after their transaction commits (Workflow's reminder). */
  readonly notifications: NotificationPort;
  /** Business addresses, for callers that address their own email (Leave, walkthrough E14). */
  readonly addresses: NotificationAddressBook;
  /** The email transport, when notifications are delivered at all (`NOTIFICATIONS_EMAIL_TRANSPORT`). */
  readonly mail:
    { readonly transport: EmailTransport; readonly publicUrl: string | undefined } | undefined;
  readonly logger: IntegrationLogger;
  readonly documentStorage: StorageAccessPort;
  /** One line per integration, for the startup log. No secret, no address. */
  readonly description: Readonly<Record<string, string>>;
}

export const integrationsFor = (
  environment: Environment,
  unitOfWork: UnitOfWork,
  logger: IntegrationLogger,
): Integrations => {
  const notifications = notificationsFor(environment, unitOfWork, logger);
  const documentStorage =
    environment.DOCUMENTS_STORAGE === 's3' && environment.DOCUMENTS_S3_BUCKET !== undefined
      ? new S3DocumentStorage(
          new S3Client(
            environment.DOCUMENTS_S3_REGION === undefined
              ? {}
              : { region: environment.DOCUMENTS_S3_REGION },
          ),
          {
            bucket: environment.DOCUMENTS_S3_BUCKET,
            maxUploadBytes: environment.DOCUMENTS_MAX_UPLOAD_BYTES,
            ...(environment.DOCUMENTS_S3_KMS_KEY_ID === undefined
              ? {}
              : { kmsKeyId: environment.DOCUMENTS_S3_KMS_KEY_ID }),
          },
        )
      : storageUnavailable;

  const transport = transportFor(environment, logger);
  return {
    notifications,
    addresses: new PostgresNotificationAddressBook(unitOfWork),
    mail:
      transport === undefined ? undefined : { transport, publicUrl: environment.WORK_PUBLIC_URL },
    logger,
    documentStorage,
    description: {
      notifications: environment.NOTIFICATIONS_EMAIL_TRANSPORT,
      documentStorage: environment.DOCUMENTS_STORAGE,
    },
  };
};

const transportFor = (
  environment: Environment,
  logger: IntegrationLogger,
): EmailTransport | undefined => {
  switch (environment.NOTIFICATIONS_EMAIL_TRANSPORT) {
    case 'ses':
      return new SesEmailTransport(
        sesClientFor(environment.NOTIFICATIONS_SES_REGION),
        environment.NOTIFICATIONS_EMAIL_FROM ?? '',
        environment.NOTIFICATIONS_SES_CONFIGURATION_SET,
      );
    case 'log':
      return new LoggingEmailTransport(logger);
    case 'none':
      return undefined;
  }
};

const notificationsFor = (
  environment: Environment,
  unitOfWork: UnitOfWork,
  logger: IntegrationLogger,
): NotificationPort => {
  const addresses = new PostgresNotificationAddressBook(unitOfWork);

  switch (environment.NOTIFICATIONS_EMAIL_TRANSPORT) {
    case 'ses':
      return new DeliveringNotificationPort(
        addresses,
        new SesEmailTransport(
          sesClientFor(environment.NOTIFICATIONS_SES_REGION),
          environment.NOTIFICATIONS_EMAIL_FROM ?? '',
          environment.NOTIFICATIONS_SES_CONFIGURATION_SET,
        ),
        logger,
        environment.WORK_PUBLIC_URL,
      );
    case 'log':
      return new DeliveringNotificationPort(
        addresses,
        new LoggingEmailTransport(logger),
        logger,
        environment.WORK_PUBLIC_URL,
      );
    case 'none':
      return new RecordingNotificationPort();
  }
};
