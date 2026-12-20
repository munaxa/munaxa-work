import { Module } from '@nestjs/common';

import { environmentProvider } from '../configuration/environment.provider.js';
import { DatabaseModule } from '../persistence/database.module.js';
import { CloudSetupWorker } from './cloud-setup.worker.js';

/**
 * Munaxa Control's "New customer" for Work in the cloud (`CloudSetupWorker`). The deletion of a
 * cancelled customer's data 90 days later is not here: it runs only in its own task
 * (`cloud-deletion.module.ts`, security review 20 Dec, M-2).
 */
@Module({
  imports: [DatabaseModule],
  providers: [environmentProvider, CloudSetupWorker],
})
export class CloudSetupModule {}
