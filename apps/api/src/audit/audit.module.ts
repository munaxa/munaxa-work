import { Module } from '@nestjs/common';

import { DatabaseModule } from '../persistence/database.module.js';

import { IdentifierDisclosuresController } from './identifier-disclosures.controller.js';

/**
 * Company-wide audit reads for HR (M-8): who was shown a government identifier. Other audit trails
 * stay with the module that owns them (compensation and leave adjustments, document access).
 */
@Module({
  imports: [DatabaseModule],
  controllers: [IdentifierDisclosuresController],
})
export class AuditModule {}
