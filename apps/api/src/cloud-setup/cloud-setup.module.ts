import { Module } from '@nestjs/common';

import { environmentProvider } from '../configuration/environment.provider.js';
import { DatabaseModule } from '../persistence/database.module.js';
import { CloudSetupWorker } from './cloud-setup.worker.js';

/** Munaxa Control's "New customer" for Work in the cloud (`CloudSetupWorker`). */
@Module({
  imports: [DatabaseModule],
  providers: [environmentProvider, CloudSetupWorker],
})
export class CloudSetupModule {}
