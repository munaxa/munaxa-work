import { Dispatcher, type PermissionChecker } from '@work/kernel';
import { describe, expect, it } from 'vitest';

import { leaveModule } from './leave-module.js';
import { LeavePermissions } from './leave-permissions.js';
import { configured } from './leave-scenarios.js';
import type { MyProfileView } from './self-service-people.js';

/**
 * Stand-ins in the employee's own profile (owner, 13 Dec 2026): the stand-in is told whom they
 * approve for and until when; an employee whose manager is covered learns who decides meanwhile.
 * Nobody else's cover reaches anybody.
 */

const SARA = 'user:sara';
const YOUSEF = 'user:yousef';
const LINA = 'user:lina';

const permitting = (...granted: readonly string[]): PermissionChecker => ({
  holds: (permission) => Promise.resolve(granted.includes(permission)),
});

describe('stand-ins in my profile', () => {
  it('tells a stand-in whom they approve for, and the covered manager’s team who decides', async () => {
    const configuration = await configured();
    const { harness } = configuration;
    const sara = configuration.employmentId;
    const yousef = harness.employment.addOne();
    const omar = harness.employment.addOne();
    const lina = harness.employment.addOne();
    harness.audience.employs(SARA, sara);
    harness.audience.employs(YOUSEF, yousef);
    harness.audience.employs(LINA, lina);
    harness.audience.reportsTo(sara, omar);
    harness.audience.reportsTo(lina, harness.employment.addOne());
    const until = new Date('2026-08-07T21:00:00.000Z');
    harness.audience.covers(yousef, omar, until);

    const dispatcher = new Dispatcher(permitting(LeavePermissions.readOwn));
    for (const handler of leaveModule(harness.dependencies).queries ?? []) {
      dispatcher.registerQuery(handler);
    }
    const profileOf = (actor: string) =>
      harness.as(actor, async () => {
        const result = await dispatcher.ask<MyProfileView>({ queryName: 'leave.my-profile' });
        if (!result.ok) throw new Error('refused');
        return result.value;
      });

    const [saraView, yousefView, linaView] = [
      await profileOf(SARA),
      await profileOf(YOUSEF),
      await profileOf(LINA),
    ];

    expect(saraView.managerStandIn?.employmentId).toBe(yousef);
    expect(saraView.standingInFor).toBeUndefined();
    expect(yousefView.standingInFor?.map((one) => [one.approver.employmentId, one.until])).toEqual([
      [omar, until],
    ]);
    expect(linaView.managerStandIn).toBeUndefined();
    expect(linaView.standingInFor).toBeUndefined();
  });
});
