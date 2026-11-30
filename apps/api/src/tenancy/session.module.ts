import { Module } from '@nestjs/common';

import { IdentityModule } from '../identity/identity.module.js';
import { DatabaseModule } from '../persistence/database.module.js';

import { SessionProfileController } from './session-profile.controller.js';
import { SessionTenantsController } from './session-tenants.controller.js';

/**
 * The caller's own session: which tenants they may act in before one is chosen (MW-007), and who
 * they are in the tenant they chose (`GET /session/me`: name, company, language, grants).
 *
 * Its own module so that the one principal-only route sits apart from every tenant-scoped one, and
 * reads the membership directory the identity module already builds rather than a second copy.
 */
@Module({
  imports: [IdentityModule, DatabaseModule],
  controllers: [SessionTenantsController, SessionProfileController],
})
export class SessionModule {}
