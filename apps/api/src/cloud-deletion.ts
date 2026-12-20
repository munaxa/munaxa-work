import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { loadProcessEnvironment } from '@work/config';

import { CloudDeletionModule } from './cloud-setup/cloud-deletion.module.js';

/**
 * The deletion task (20 Dec 2026): deletes cancelled cloud customers' Work data once Munaxa
 * Control's 90 days run out. Its own process, one copy, never the API (security review 20 Dec,
 * M-2): `node dist/cloud-deletion.js` with `WORK_CLOUD_DELETION=enabled` and the owner role's
 * `DATABASE_URL`. It serves nothing and listens on no port; it stops on SIGTERM.
 */
const bootstrap = async (): Promise<void> => {
  const environment = loadProcessEnvironment();
  if (environment.WORK_CLOUD_DELETION !== 'enabled') {
    throw new Error('WORK_CLOUD_DELETION is not enabled: this process has nothing to do.');
  }
  const context = await NestFactory.createApplicationContext(CloudDeletionModule, {
    bufferLogs: true,
  });
  context.useLogger(context.get(Logger));
  context.enableShutdownHooks();
};

bootstrap().catch((error: unknown) => {
  process.stderr.write(`Failed to start: ${String(error)}\n`);
  process.exitCode = 1;
});
