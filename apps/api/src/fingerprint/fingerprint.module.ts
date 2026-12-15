import { Module } from '@nestjs/common';

import { IdentityModule } from '../identity/identity.module.js';
import { LicensingModule } from '../licensing/licensing.module.js';
import { DatabaseModule } from '../persistence/database.module.js';

import { FingerprintAdminService } from './fingerprint-admin.service.js';
import { FingerprintConnectorService } from './fingerprint-connector.service.js';
import { FingerprintAdminController } from './fingerprint-admin.controller.js';
import { ConnectorKeyGuard } from './connector-key-guard.js';
import { FingerprintConnectorController } from './fingerprint.controller.js';

/**
 * Fingerprint devices (owner approved the Munaxa Attendance Connector design, 15 Dec 2026): the
 * connector's own endpoints and the admin page's. An adapter outside the Attendance module, as
 * ADR-0057 asks of every device: it turns a reader's numbers into employments and records each
 * reading through Attendance's own command, so no vendor field reaches the module.
 */
@Module({
  imports: [IdentityModule, DatabaseModule, LicensingModule],
  controllers: [FingerprintConnectorController, FingerprintAdminController],
  providers: [FingerprintConnectorService, FingerprintAdminService, ConnectorKeyGuard],
})
export class FingerprintModule {}
