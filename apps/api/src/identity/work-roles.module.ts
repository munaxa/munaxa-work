import { Module } from '@nestjs/common';
import { IdentityDispatcher } from '@work/identity';
import { Dispatcher } from '@work/kernel';
import { platformAuthenticationFrom, type Environment } from '@work/config';

import { ENVIRONMENT, environmentProvider } from '../configuration/environment.provider.js';

import { DISPATCHER } from './identity.tokens.js';
import { IdentityModule } from './identity.module.js';
import { DatabaseModule } from '../persistence/database.module.js';

import { ColleagueInvitationsController } from './colleague-invitations.controller.js';
import {
  EmployeeLoginRehireController,
  EmployeeLoginRehireService,
} from './employee-login-rehire.js';
import { EmployeeLoginBlockController, EmployeeLoginBlockService } from './employee-login-block.js';
import { EmployeeLoginsController } from './employee-logins.controller.js';
import { EmployeeNumberLoginsController } from './employee-number-logins.controller.js';
import { EmployeeNumberLoginsService } from './employee-logins.numbers.js';
import { EmployeeLoginsService } from './employee-logins.service.js';
import { IdentityAccountsClient } from './identity-accounts.client.js';
import { InvitationAcceptanceController } from './invitation-acceptance.controller.js';
import { MemberAdmissionController } from './member-admission.controller.js';
import { MemberRemovalController, MemberRemovalService } from './member-removal.controller.js';
import { SignInRuleController, SignInRuleService } from './sign-in-rule.js';
import { workRolesBaseFrom } from './work-roles.client.js';
import { WORK_ROLES_CLIENT } from './work-role-calls.js';
import { WorkRolesController } from './work-roles.controller.js';

/**
 * The routes that call Identity on a person's behalf: the company administrator's Work role routes
 * (ADR-0081), "Add employee login", member sign-in details and admitting a known account (ADR-0082),
 * all through Identity's organisation API bound to the current tenant; and invitation acceptance,
 * which finds its tenant from the token's organisation. Its own module so the identity composition root stays in budget and
 * the one route family that calls Identity on a person's behalf sits apart.
 *
 * Without Platform authentication configured nobody is authenticated, so these routes are never
 * reached; the client is then built against nothing and answers `work.identity_unavailable`.
 */
@Module({
  imports: [IdentityModule, DatabaseModule],
  controllers: [
    WorkRolesController,
    ColleagueInvitationsController,
    EmployeeLoginsController,
    EmployeeNumberLoginsController,
    EmployeeLoginRehireController,
    EmployeeLoginBlockController,
    MemberAdmissionController,
    MemberRemovalController,
    InvitationAcceptanceController,
    SignInRuleController,
  ],
  providers: [
    environmentProvider,
    EmployeeLoginsService,
    EmployeeNumberLoginsService,
    EmployeeLoginRehireService,
    EmployeeLoginBlockService,
    MemberRemovalService,
    SignInRuleService,
    {
      provide: IdentityDispatcher,
      inject: [DISPATCHER],
      useFactory: (dispatcher: Dispatcher): IdentityDispatcher =>
        new IdentityDispatcher(dispatcher),
    },
    {
      provide: WORK_ROLES_CLIENT,
      inject: [ENVIRONMENT],
      useFactory: (environment: Environment): IdentityAccountsClient => {
        const configuration = platformAuthenticationFrom(environment);
        return new IdentityAccountsClient(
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
