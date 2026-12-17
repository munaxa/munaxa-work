import { Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { loadProcessEnvironment } from '@work/config';

import { environmentProvider } from './configuration/environment.provider.js';
import { DatabaseModule } from './persistence/database.module.js';
import { HealthModule } from './health/health.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { SessionModule } from './tenancy/session.module.js';
import { WorkRolesModule } from './identity/work-roles.module.js';
import { AuditModule } from './audit/audit.module.js';
import { OrganizationModule } from './organization/organization.module.js';
import { PeopleModule } from './people/people.module.js';
import { EmploymentModule } from './employment/employment.module.js';
import { RecruitmentModule } from './recruitment/recruitment.module.js';
import { OnboardingModule } from './onboarding/onboarding.module.js';
import { AttendanceModule } from './attendance/attendance.module.js';
import { FingerprintModule } from './fingerprint/fingerprint.module.js';
import { LeaveModule } from './leave/leave.module.js';
import { CompensationModule } from './compensation/compensation.module.js';
import { PayrollModule } from './payroll/payroll.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { RelationsModule } from './relations/relations.module.js';
import { AssetsModule } from './assets/assets.module.js';
import { LettersModule } from './letters/letters.module.js';
import { LoansModule } from './loans/loans.module.js';
import { AnnouncementsModule } from './announcements/announcements.module.js';
import { PerformanceModule } from './performance/performance.module.js';
import { CareerModule } from './career/career.module.js';
import { LearningModule } from './learning/learning.module.js';
import { WorkflowModule } from './workflow/workflow.module.js';
import { CorrelationMiddleware } from './observability/correlation.middleware.js';
import { AuthenticatedTenantGuard } from './tenancy/authenticated-tenant.guard.js';
import { EntitlementGuard } from './licensing/entitlement.guard.js';
import { LicensingModule } from './licensing/licensing.module.js';
import { CloudSetupModule } from './cloud-setup/cloud-setup.module.js';
import { TenantMiddleware } from './tenancy/tenant.middleware.js';
import { loggingOptions } from './observability/logging.js';

/**
 * The composition root.
 *
 * Business modules register themselves through the module registry, which derives their
 * permissions, navigation and health from what they declare — see `identity.module.ts` for the
 * shape every later module follows.
 */
@Module({
  imports: [
    LoggerModule.forRoot(loggingOptions(loadProcessEnvironment())),
    DatabaseModule,
    LicensingModule,
    CloudSetupModule,
    IdentityModule,
    OrganizationModule,
    PeopleModule,
    EmploymentModule,
    RecruitmentModule,
    OnboardingModule,
    AttendanceModule,
    FingerprintModule,
    LeaveModule,
    CompensationModule,
    PayrollModule,
    DocumentsModule,
    RelationsModule,
    AssetsModule,
    LettersModule,
    LoansModule,
    AnnouncementsModule,
    PerformanceModule,
    LearningModule,
    CareerModule,
    WorkflowModule,
    HealthModule,
    SessionModule,
    WorkRolesModule,
    AuditModule,
  ],
  providers: [
    environmentProvider,
    {
      // Guards run before pipes, so this is what keeps "authorization before validation" true
      // at the transport as well as inside the CQRS pipeline. Routes that are legitimately
      // reachable without a tenant say so with `@PublicRoute()`; everything else is guarded by
      // default, which is the direction that fails closed.
      provide: APP_GUARD,
      useClass: AuthenticatedTenantGuard,
    },
    // After the tenant guard, so the tenant it asks about is the resolved one. A ceiling only:
    // every request it passes still faces the permission check. Permits everything under
    // LICENSING_MODE=NONE, the default.
    { provide: APP_GUARD, useClass: EntitlementGuard },
  ],
  exports: [environmentProvider],
})
export class AppModule implements NestModule {
  public configure(consumer: MiddlewareConsumer): void {
    // Order matters twice over: correlation first, so the tenant context can carry its
    // identifier; and the tenant middleware before every route, so nothing downstream can run
    // without having been through authentication and membership resolution.
    consumer.apply(CorrelationMiddleware, TenantMiddleware).forRoutes('*splat');
  }
}
