import { Module } from '@nestjs/common';

import { environmentProvider } from '../configuration/environment.provider.js';
import { DatabaseModule } from '../persistence/database.module.js';
import { CloudDeletionWorker } from './cloud-deletion.worker.js';
import { CloudSetupWorker } from './cloud-setup.worker.js';

/**
 * Munaxa Control's "New customer" for Work in the cloud (`CloudSetupWorker`), and the deletion of
 * a cancelled customer's data 90 days later (`CloudDeletionWorker`).
 */
@Module({
  imports: [DatabaseModule],
  providers: [environmentProvider, CloudSetupWorker, CloudDeletionWorker],
})
export class CloudSetupModule {}
