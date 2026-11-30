import { Module } from '@nestjs/common';
import { IdentityDispatcher } from '@work/identity';
import { Dispatcher } from '@work/kernel';
import { platformAuthenticationFrom, type Environment } from '@work/config';

import { ENVIRONMENT, environmentProvider } from '../configuration/environment.provider.js';

import { DISPATCHER } from './identity.tokens.js';
import { IdentityModule } from './identity.module.js';
import { IdentityWorkRolesClient, workRolesBaseFrom } from './work-roles.client.js';
import { WORK_ROLES_CLIENT } from './work-role-calls.js';
import { WorkRolesController } from './work-roles.controller.js';

/**
 * The company administrator's Work role routes (ADR-0081): Identity's organisation role API,
 * bound to the current tenant. Its own module so the identity composition root stays in budget and
 * the one route family that calls Identity on a person's behalf sits apart.
 *
 * Without Platform authentication configured nobody is authenticated, so these routes are never
 * reached; the client is then built against nothing and answers `work.identity_unavailable`.
 */
@Module({
  imports: [IdentityModule],
  controllers: [WorkRolesController],
  providers: [
    environmentProvider,
    {
      provide: IdentityDispatcher,
      inject: [DISPATCHER],
      useFactory: (dispatcher: Dispatcher): IdentityDispatcher =>
        new IdentityDispatcher(dispatcher),
    },
    {
      provide: WORK_ROLES_CLIENT,
      inject: [ENVIRONMENT],
      useFactory: (environment: Environment): IdentityWorkRolesClient => {
        const configuration = platformAuthenticationFrom(environment);
        return new IdentityWorkRolesClient(
          configuration === undefined
            ? 'http://identity.invalid/'
            : workRolesBaseFrom(configuration),
          environment.PLATFORM_AUTH_INTROSPECTION_TIMEOUT_MS,
          undefined,
          environment.IDENTITY_PRODUCT_CREDENTIAL,
        );
      },
    },
  ],
})
export class WorkRolesModule {}
