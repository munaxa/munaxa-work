import {
  documentsModule,
  postgresDocumentsStores,
  storageUnavailable,
  type StorageAccessPort,
} from '@work/documents';
import { systemClock } from '@work/payroll';
import type { PermissionChecker, UnitOfWork, WorkModule } from '@work/kernel';

import type { DeferredPayrollDispatcher } from '../payroll/payroll.composition.js';
import { DocumentsOwnerDirectory, DocumentsPersonIdentifiers } from './documents-sources.js';

/**
 * Documents' composition: two cross-module adapters, the PostgreSQL stores, and the storage the
 * deployment chose (H-6).
 *
 * `storage` is `S3DocumentStorage` when `DOCUMENTS_STORAGE=s3`, and `storageUnavailable` otherwise.
 * The latter is not a fake and not a stub: it returns nothing and says `available: false`, which is
 * the difference between "the capability is not wired" and "the capability is broken". Nothing here
 * ever fabricates a link in front of a caller expecting a passport scan.
 *
 * `systemClock` comes from `@work/payroll` because it is the only exported system clock in the
 * repository and every module that needs one already uses it. Duplicating it per module is how two
 * clocks come to disagree.
 */
export const documentsModuleFor = (
  unitOfWork: UnitOfWork,
  dispatcher: DeferredPayrollDispatcher,
  permissions: PermissionChecker,
  storage: StorageAccessPort = storageUnavailable,
): WorkModule =>
  documentsModule({
    unitOfWork,
    stores: postgresDocumentsStores(),
    owners: new DocumentsOwnerDirectory(dispatcher),
    identifiers: new DocumentsPersonIdentifiers(dispatcher),
    // The deployment's choice; `storageUnavailable` unless DOCUMENTS_STORAGE=s3. Never a fake URL.
    storage,
    permissions,
    clock: systemClock,
  });
