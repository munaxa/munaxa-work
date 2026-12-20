import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { loadProcessEnvironment } from '@work/config';

import { environmentProvider } from '../configuration/environment.provider.js';
import { loggingOptions } from '../observability/logging.js';
import { DatabaseModule } from '../persistence/database.module.js';
import { CloudDeletionWorker } from './cloud-deletion.worker.js';

/**
 * The deletion task's whole application (`node dist/cloud-deletion.js`): the database, logging and
 * the deletion worker, nothing that serves a request. It runs as one copy, as the owner role (the
 * only role that may close and purge a company), with its own storage rights; the API holds none of
 * them (security review 20 Dec, M-2, L-1, I-2).
 */
@Module({
  imports: [LoggerModule.forRoot(loggingOptions(loadProcessEnvironment())), DatabaseModule],
  providers: [environmentProvider, CloudDeletionWorker],
})
export class CloudDeletionModule {}
