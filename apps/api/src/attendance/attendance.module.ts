import { Module } from '@nestjs/common';
import {
  AttendanceController,
  AttendanceCorrectionController,
  AttendanceDayController,
  AttendanceDispatcher,
  AttendanceRosterController,
  AttendanceScheduleController,
  AttendanceDefinitionChangeController,
  AttendanceShiftController,
  AttendanceTransferController,
  AttendanceWorkSiteController,
  MyAttendanceController,
} from '@work/attendance';
import { Dispatcher } from '@work/kernel';

import { DISPATCHER } from '../identity/identity.tokens.js';
import { IdentityModule } from '../identity/identity.module.js';
import { DatabaseModule } from '../persistence/database.module.js';
import { MissedPunchAlerts } from './missed-punch-alerts.js';
import { AttendanceHousekeeping } from './attendance-housekeeping.js';

/**
 * Attendance's transport, dispatching through the pipeline the identity module assembled.
 *
 * The registry and the dispatcher are shared across modules deliberately: permissions, navigation
 * and health are derived from *every* registered module, so a second dispatcher would give the
 * administration screen a fraction of the permissions. What is not shared is the transport — a
 * module owns its own controllers.
 *
 * The module's *composition* lives in `attendance.composition.ts` rather than here, because the
 * identity module's composition registers Attendance on the shared registry while this file imports
 * the identity module to reach the dispatcher. Keeping both in one file would make those two facts
 * a cycle — the same shape every module before it has.
 */
@Module({
  imports: [IdentityModule, DatabaseModule],
  // Order matters, and it is load-bearing rather than cosmetic. Every controller here claims the
  // bare `/attendance` prefix, and Nest resolves a route by the order its controllers were
  // declared. The literal segments — `imports`, `roster`, `shifts`, `schedules`, `corrections`,
  // `exceptions` — come first, and the main controller declares
  // `days/:employmentId/:attendanceDate` last, because a two-segment pattern would otherwise
  // swallow `days/:attendanceDayId/approval`.
  controllers: [
    // `me/attendance` claims a prefix no other controller declares, so its position is free.
    MyAttendanceController,
    AttendanceWorkSiteController,
    AttendanceTransferController,
    AttendanceRosterController,
    AttendanceShiftController,
    AttendanceScheduleController,
    AttendanceDefinitionChangeController,
    AttendanceCorrectionController,
    AttendanceDayController,
    AttendanceController,
  ],
  providers: [
    {
      provide: AttendanceDispatcher,
      inject: [DISPATCHER],
      useFactory: (dispatcher: Dispatcher): AttendanceDispatcher =>
        new AttendanceDispatcher(dispatcher),
    },
    // The morning's missed-punch alerts (owner, 9 Dec 2026).
    MissedPunchAlerts,
    // Opens the days nobody punched on and recalculates stale days, hourly (audit, 9 Dec 2026).
    AttendanceHousekeeping,
  ],
})
export class AttendanceModule {}
