import { S3Client } from '@aws-sdk/client-s3';
import type { Environment } from '@work/config';
import { storageUnavailable, type StorageAccessPort } from '@work/documents';
import { PostgresNotificationAddressBook } from '@work/identity';
import { RecordingNotificationPort, type NotificationPort, type UnitOfWork } from '@work/kernel';

import { DeliveringNotificationPort } from './delivering-notification-port.js';
import {
  LoggingEmailTransport,
  SesEmailTransport,
  sesClientFor,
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

  return {
    notifications,
    documentStorage,
    description: {
      notifications: environment.NOTIFICATIONS_EMAIL_TRANSPORT,
      documentStorage: environment.DOCUMENTS_STORAGE,
    },
  };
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
