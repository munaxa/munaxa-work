import { randomUUID } from 'node:crypto';

import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { attendanceHousekeeping, type AttendanceDependencies } from '@work/attendance';
import { runInContext, type Dispatcher, type MachineContext, type UnitOfWork } from '@work/kernel';
import type { Pool } from 'pg';

import { DISPATCHER } from '../identity/identity.tokens.js';
import type { Integrations } from '../integrations/integrations.js';
import { INTEGRATIONS } from '../integrations/integrations.provider.js';
import { LicensingGate } from '../licensing/licensing.gate.js';
import { DATABASE_POOL, UNIT_OF_WORK } from '../persistence/database.module.js';
import { DeferredAttendanceSender, attendanceDependenciesFor } from './attendance.composition.js';

/**
 * The hourly attendance housekeeping (attendance audit, 9 Dec 2026).
 *
 * Before it, two things happened only when somebody pressed a button: a day was calculated after
 * its punches arrived only if someone recalculated, and **a day nobody punched on never existed**,
 * so a scheduled employee who did not come had no absence anywhere (audit C-3). Every hour, for each
 * company with a published attendance policy (asked through the one function that may look across
 * companies, migration 20261209220000), as that company's machine:
 *
 * 1. the days of the last two dates on which something was expected of an active employment are
 *    opened and calculated, so an absence is an absence;
 * 2. days whose inputs moved are recalculated, a bounded batch at a time.
 *
 * Safe with several API copies: opening a day is guarded by its unique index and recalculating is
 * idempotent. A failure is logged by outcome and step, never a person or a date, and the next hour
 * tries again. A company whose licence refuses Attendance is skipped, as its readers would be.
 */

export const EVERY_HOUR = 60 * 60_000;

const SCHEDULER = 'system:attendance-housekeeping';

const nameOf = (error: unknown): string => (error instanceof Error ? error.name : 'UnknownError');

/** The companies with a published attendance policy: identifiers only. */
export const housekeptTenants = async (pool: Pool): Promise<readonly string[]> => {
  const result = await pool.query<{ tenant_id: string }>(
    'select tenant_id from app_attendance_housekeeping_tenants()',
  );
  return result.rows.map((row) => row.tenant_id);
};

/** As the licence sees it: a recalculation in Attendance. */
const HOUSEKEEPING = {
  kind: 'command',
  name: 'attendance.recalculate',
  permission: 'attendance.recalculate',
} as const;

const machineFor = (tenantId: string): MachineContext => ({
  machine: true,
  tenantId,
  executionIdentity: SCHEDULER,
  correlationId: `attendance-housekeeping:${randomUUID()}`,
});

@Injectable()
export class AttendanceHousekeeping implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly dependencies: AttendanceDependencies;
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  public constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    @Inject(UNIT_OF_WORK) unitOfWork: UnitOfWork,
    @Inject(DISPATCHER) dispatcher: Dispatcher,
    @Inject(INTEGRATIONS) private readonly integrations: Integrations,
    @Inject(LicensingGate) private readonly licensing: Pick<LicensingGate, 'admit'>,
  ) {
    const sender = new DeferredAttendanceSender();

    sender.attach(dispatcher);
    this.dependencies = attendanceDependenciesFor(unitOfWork, sender);
  }

  public onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.tick(), EVERY_HOUR);
    this.timer.unref();
  }

  public onApplicationShutdown(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }

  /** One run. Public so a test can run it without waiting an hour. */
  public async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (const tenantId of await housekeptTenants(this.pool)) {
        await this.housekeep(tenantId);
      }
    } catch (error: unknown) {
      this.warn('find-tenants', undefined, error);
    } finally {
      this.running = false;
    }
  }

  private async housekeep(tenantId: string): Promise<void> {
    const context = machineFor(tenantId);
    try {
      await runInContext(context, async () => {
        await this.licensing.admit(HOUSEKEEPING);
        await attendanceHousekeeping(this.dependencies);
      });
    } catch (error: unknown) {
      this.warn('housekeep', context.correlationId, error);
    }
  }

  private warn(step: string, correlationId: string | undefined, error: unknown): void {
    this.integrations.logger.warn(
      {
        outcome: 'failed',
        step,
        ...(correlationId === undefined ? {} : { correlationId }),
        error: nameOf(error),
      },
      'attendance housekeeping',
    );
  }
}
