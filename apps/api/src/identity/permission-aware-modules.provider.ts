import type { Provider } from '@nestjs/common';
import type { PermissionChecker, UnitOfWork, WorkModule } from '@work/kernel';

import { announcementsModuleFor } from '../announcements/announcements.composition.js';
import {
  attendanceModuleFor,
  type DeferredAttendanceSender,
} from '../attendance/attendance.composition.js';
import { careerModuleFor } from '../career/career.composition.js';
import { documentsModuleFor } from '../documents/documents.composition.js';
import type { Integrations } from '../integrations/integrations.js';
import { INTEGRATIONS } from '../integrations/integrations.provider.js';
import type { DeferredLeaveDispatcher } from '../leave/leave.composition.js';
import { LeaveNotifier } from '../leave/leave-notifications.js';
import { learningModuleFor } from '../learning/learning.composition.js';
import { lettersModuleFor } from '../letters/letters.composition.js';
import { UNIT_OF_WORK } from '../persistence/database.module.js';
import { performanceModuleFor } from '../performance/performance.composition.js';
import type { DeferredPayrollDispatcher } from '../payroll/payroll.composition.js';
import {
  recruitmentModuleFor,
  type DeferredRecruitmentSender,
} from '../recruitment/recruitment.composition.js';
import { relationsModuleFor } from '../relations/relations.composition.js';
import { workflowModuleFor } from '../workflow/workflow.composition.js';
import {
  DEFERRED_SENDERS,
  EMPLOYMENT_MODULE,
  PEOPLE_MODULE,
  PERMISSION_AWARE_MODULES,
  PERMISSION_CHECKER,
} from './identity.tokens.js';

/** The deferred senders these compositions use, out of the composition root's set. */
interface Senders {
  readonly attendance: DeferredAttendanceSender;
  readonly leave: DeferredLeaveDispatcher;
  readonly payroll: DeferredPayrollDispatcher;
  readonly recruitment: DeferredRecruitmentSender;
}

/** The modules whose reads depend on what the caller holds, built once and shared. */
export interface PermissionAwareModules {
  readonly people: WorkModule;
  readonly employment: WorkModule;
  readonly attendance: WorkModule;
  readonly documents: WorkModule;
  readonly letters: WorkModule;
  readonly performance: WorkModule;
  readonly learning: WorkModule;
  readonly career: WorkModule;
  readonly workflow: WorkModule;
  readonly relations: WorkModule;
  /** Offers carry the proposed salary, so an application shows them only with `offer.read`. */
  readonly recruitment: WorkModule;
  /** Leave's emails to the manager and the employee (walkthrough E14): event handlers only. */
  readonly leaveNotifications: WorkModule;
  /** Announcements (8 Dec 2026): needs the phones, so it is built where the integrations are. */
  readonly announcements: WorkModule;
}

/**
 * Moved out of `identity.module.ts` when the deployment's integrations joined it (H-6): Documents
 * receives the file storage and Workflow the notification port the environment selected.
 * Attendance joined it when a day's read started hiding punch evidence from callers without
 * `attendance.event.read`.
 *
 * `useFactory` takes a rest tuple, in the order of `inject`, because six inputs exceed the
 * five-parameter budget and splitting the provider would only hide the same six somewhere else.
 */
export const permissionAwareModulesProvider: Provider = {
  provide: PERMISSION_AWARE_MODULES,
  inject: [
    UNIT_OF_WORK,
    PERMISSION_CHECKER,
    DEFERRED_SENDERS,
    PEOPLE_MODULE,
    EMPLOYMENT_MODULE,
    INTEGRATIONS,
  ],
  useFactory: (
    ...[unitOfWork, permissions, senders, people, employment, integrations]: [
      UnitOfWork,
      PermissionChecker,
      Senders,
      WorkModule,
      WorkModule,
      Integrations,
    ]
  ): PermissionAwareModules => ({
    people,
    employment,
    attendance: attendanceModuleFor(unitOfWork, permissions, senders.attendance),
    documents: documentsModuleFor(
      unitOfWork,
      senders.payroll,
      permissions,
      integrations.documentStorage,
    ),
    letters: lettersModuleFor(unitOfWork, senders.payroll, permissions),
    performance: performanceModuleFor(unitOfWork, senders.payroll, permissions),
    learning: learningModuleFor(unitOfWork, senders.payroll, permissions),
    career: careerModuleFor(unitOfWork, senders.payroll, permissions),
    workflow: workflowModuleFor(
      unitOfWork,
      senders.payroll,
      senders.recruitment,
      permissions,
      integrations.notifications,
    ),
    relations: relationsModuleFor(unitOfWork, senders.payroll, permissions),
    recruitment: recruitmentModuleFor(unitOfWork, senders.recruitment, permissions),
    leaveNotifications: new LeaveNotifier(
      senders.leave,
      integrations.addresses,
      integrations.mail,
      integrations.logger,
      integrations.push,
    ).module(),
    announcements: announcementsModuleFor(unitOfWork, integrations.push, integrations.logger),
  }),
};
