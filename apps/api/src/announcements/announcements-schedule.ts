import { randomUUID } from 'node:crypto';

import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  AnnouncementsPermissions,
  releaseDueAnnouncements,
  type AnnouncementsDependencies,
} from '@work/announcements';
import { runInContext, type MachineContext, type UnitOfWork } from '@work/kernel';
import type { Pool } from 'pg';

import type { Integrations } from '../integrations/integrations.js';
import { INTEGRATIONS } from '../integrations/integrations.provider.js';
import { LicensingGate } from '../licensing/licensing.gate.js';
import { DATABASE_POOL, UNIT_OF_WORK } from '../persistence/database.module.js';
import { announcementsDependenciesFor } from './announcements.composition.js';

/** How often planned announcements are looked for. */
export const EVERY_MINUTE = 60_000;

/** The audit subject a release is stamped with; the same one the release itself writes. */
const SCHEDULER = 'system:announcements-schedule';

const nameOf = (error: unknown): string => (error instanceof Error ? error.name : 'UnknownError');

/**
 * The companies with a planned announcement due now, longest waiting first: identifiers only,
 * through the one function that may look across companies for this (migration 20261209090000).
 */
export const dueTenants = async (pool: Pool): Promise<readonly string[]> => {
  const result = await pool.query<{ tenant_id: string }>(
    'select tenant_id from app_announcement_due_tenants()',
  );
  return result.rows.map((row) => row.tenant_id);
};

/** The release, as the licence sees it: a write in Announcements. */
const RELEASE = {
  kind: 'command',
  name: 'announcements.release-due',
  permission: AnnouncementsPermissions.manage,
} as const;

/** A machine acting for one company, on nobody's behalf, for one release. */
const machineFor = (tenantId: string): MachineContext => ({
  machine: true,
  tenantId,
  executionIdentity: SCHEDULER,
  correlationId: `announcements-schedule:${randomUUID()}`,
});

/**
 * Sends planned announcements at their minute (owner, 8 Dec 2026). Once a minute it asks which
 * companies have one due and releases them, one company at a time, as that company's machine.
 *
 * Safe with several API copies running: the release is one conditional update, so only one copy
 * changes a row and only that copy tells the phones. A check that is still running when the next
 * minute comes is not doubled. Nothing here ever stops the API: a failure is logged and the next
 * minute tries again. When the API is off, a due announcement goes out at the first check after
 * it starts. A company whose licence refuses writes is skipped, as its own readers would be.
 */
@Injectable()
export class AnnouncementSchedule implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly dependencies: AnnouncementsDependencies;
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  public constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    @Inject(UNIT_OF_WORK) unitOfWork: UnitOfWork,
    @Inject(INTEGRATIONS) private readonly integrations: Integrations,
    @Inject(LicensingGate) private readonly licensing: Pick<LicensingGate, 'admit'>,
  ) {
    this.dependencies = announcementsDependenciesFor(
      unitOfWork,
      integrations.push,
      integrations.logger,
    );
  }

  public onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.tick(), EVERY_MINUTE);
    this.timer.unref();
  }

  public onApplicationShutdown(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }

  /** One check. Public so a test can run it without waiting a minute. */
  public async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (const tenantId of await dueTenants(this.pool)) {
        await this.release(tenantId);
      }
    } catch (error: unknown) {
      this.integrations.logger.warn(
        { outcome: 'failed', step: 'find-due', error: nameOf(error) },
        'announcements schedule',
      );
    } finally {
      this.running = false;
    }
  }

  private async release(tenantId: string): Promise<void> {
    const context = machineFor(tenantId);
    try {
      // A suspended or ended company sends nothing, exactly as its readers release nothing
      // (review M-1): the licence is asked as the machine, before the release.
      await runInContext(context, async () => {
        await this.licensing.admit(RELEASE);
        await releaseDueAnnouncements(this.dependencies);
      });
    } catch (error: unknown) {
      this.integrations.logger.warn(
        {
          outcome: 'failed',
          step: 'release',
          correlationId: context.correlationId,
          error: nameOf(error),
        },
        'announcements schedule',
      );
    }
  }
}
