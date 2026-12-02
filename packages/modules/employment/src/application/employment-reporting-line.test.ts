import { beforeEach, describe, expect, it } from 'vitest';

import type { EmploymentSnapshot } from '../contracts/views.js';

import {
  JUNE,
  MARCH,
  SEPTEMBER,
  TENANT_A,
  anActiveEmployment,
  asTenant,
  ask,
  harnessFor,
  send,
  testClock,
  type Harness,
} from './employment-test-harness.js';

/**
 * The managerial relationship: who an employment reports to, as at a date.
 *
 * Split from the assignment suite to keep each file inside the size budget; the property is the
 * same one, **a change never edits**.
 */
describe('the managerial relationship', () => {
  let harness: Harness;

  beforeEach(() => {
    testClock.reset();
    harness = harnessFor(TENANT_A);
  });

  it('names a manager by employment, and resolves it as at a date', () =>
    asTenant(TENANT_A, async () => {
      const employee = await anActiveEmployment(harness);
      const manager = await anActiveEmployment(harness);

      const changed = await send(harness, {
        commandName: 'employment.change-manager',
        employmentId: employee.employmentId,
        managerEmploymentId: manager.employmentId,
        effectiveFrom: MARCH,
      });

      expect(changed.ok).toBe(true);

      const read = await ask<EmploymentSnapshot>(harness, {
        queryName: 'employment.read-employment',
        employmentId: employee.employmentId,
        asOf: JUNE,
      });

      if (!read.ok) throw new Error('expected a snapshot');
      expect(read.value.employment.managerEmploymentId).toBe(manager.employmentId);
    }));

  /** The second question §13 asks by name: who was this employee's manager at that time. */
  it('answers who somebody’s manager was on a past date after the manager changed', () =>
    asTenant(TENANT_A, async () => {
      const employee = await anActiveEmployment(harness);
      const first = await anActiveEmployment(harness);
      const second = await anActiveEmployment(harness);

      await send(harness, {
        commandName: 'employment.change-manager',
        employmentId: employee.employmentId,
        managerEmploymentId: first.employmentId,
        effectiveFrom: MARCH,
      });
      await send(harness, {
        commandName: 'employment.change-manager',
        employmentId: employee.employmentId,
        managerEmploymentId: second.employmentId,
        effectiveFrom: SEPTEMBER,
      });

      const inJune = await ask<EmploymentSnapshot>(harness, {
        queryName: 'employment.read-employment',
        employmentId: employee.employmentId,
        asOf: JUNE,
      });

      if (!inJune.ok) throw new Error('expected a snapshot');
      expect(inJune.value.employment.managerEmploymentId).toBe(first.employmentId);
    }));

  /** A back-dated manager change answered 500 against PostgreSQL (walkthrough 2 Dec). */
  it('bounds a back-dated manager change at the start of the change that already followed it', () =>
    asTenant(TENANT_A, async () => {
      const employee = await anActiveEmployment(harness);
      const first = await anActiveEmployment(harness);
      const second = await anActiveEmployment(harness);
      const third = await anActiveEmployment(harness);

      await send(harness, {
        commandName: 'employment.change-manager',
        employmentId: employee.employmentId,
        managerEmploymentId: first.employmentId,
        effectiveFrom: MARCH,
      });
      await send(harness, {
        commandName: 'employment.change-manager',
        employmentId: employee.employmentId,
        managerEmploymentId: second.employmentId,
        effectiveFrom: SEPTEMBER,
      });

      const backDated = await send(harness, {
        commandName: 'employment.change-manager',
        employmentId: employee.employmentId,
        managerEmploymentId: third.employmentId,
        effectiveFrom: JUNE,
      });

      expect(backDated.ok).toBe(true);

      const managerOn = async (asOf: Date): Promise<string | undefined> => {
        const read = await ask<EmploymentSnapshot>(harness, {
          queryName: 'employment.read-employment',
          employmentId: employee.employmentId,
          asOf,
        });

        if (!read.ok) throw new Error('expected a snapshot');
        return read.value.employment.managerEmploymentId;
      };

      // March→June the first, June→September the third, September onward the second.
      expect(await managerOn(new Date('2026-04-15T00:00:00Z'))).toBe(first.employmentId);
      expect(await managerOn(new Date('2026-07-15T00:00:00Z'))).toBe(third.employmentId);
      expect(await managerOn(new Date('2026-10-15T00:00:00Z'))).toBe(second.employmentId);
    }));

  it('refuses a manager whose own employment has ended', () =>
    asTenant(TENANT_A, async () => {
      const employee = await anActiveEmployment(harness);
      const manager = await anActiveEmployment(harness);

      await send(harness, {
        commandName: 'employment.end-employment',
        employmentId: manager.employmentId,
        endDate: '2026-05-31',
        endReasonCode: 'resignation',
        expectedVersion: 2,
      });

      const changed = await send(harness, {
        commandName: 'employment.change-manager',
        employmentId: employee.employmentId,
        managerEmploymentId: manager.employmentId,
      });

      expect(changed.ok).toBe(false);
      if (!changed.ok && changed.error.kind === 'conflict') {
        expect(changed.error.reason).toBe('manager_employment_ended');
      } else {
        throw new Error('expected a conflict');
      }
    }));

  it('refuses a change that would close a loop in the hierarchy', () =>
    asTenant(TENANT_A, async () => {
      const top = await anActiveEmployment(harness);
      const middle = await anActiveEmployment(harness);

      await send(harness, {
        commandName: 'employment.change-manager',
        employmentId: middle.employmentId,
        managerEmploymentId: top.employmentId,
      });

      const circular = await send(harness, {
        commandName: 'employment.change-manager',
        employmentId: top.employmentId,
        managerEmploymentId: middle.employmentId,
      });

      expect(circular.ok).toBe(false);
      if (!circular.ok && circular.error.kind === 'conflict') {
        expect(circular.error.reason).toBe('reporting_line_would_close_a_loop');
      } else {
        throw new Error('expected a conflict');
      }
    }));

  /** Saved against PostgreSQL once a later change was scheduled (walkthrough 2 Dec). */
  it('refuses a loop that exists today although a later change is already scheduled', () =>
    asTenant(TENANT_A, async () => {
      const top = await anActiveEmployment(harness);
      const middle = await anActiveEmployment(harness);
      const elsewhere = await anActiveEmployment(harness);

      await send(harness, {
        commandName: 'employment.change-manager',
        employmentId: middle.employmentId,
        managerEmploymentId: top.employmentId,
        effectiveFrom: MARCH,
      });
      await send(harness, {
        commandName: 'employment.change-manager',
        employmentId: middle.employmentId,
        managerEmploymentId: elsewhere.employmentId,
        effectiveFrom: SEPTEMBER,
      });

      const circular = await send(harness, {
        commandName: 'employment.change-manager',
        employmentId: top.employmentId,
        managerEmploymentId: middle.employmentId,
        effectiveFrom: JUNE,
      });

      expect(circular.ok).toBe(false);
      if (!circular.ok && circular.error.kind === 'conflict') {
        expect(circular.error.reason).toBe('reporting_line_would_close_a_loop');
      } else {
        throw new Error('expected a conflict');
      }
    }));

  it('refuses somebody as their own manager', () =>
    asTenant(TENANT_A, async () => {
      const employment = await anActiveEmployment(harness);
      const changed = await send(harness, {
        commandName: 'employment.change-manager',
        employmentId: employment.employmentId,
        managerEmploymentId: employment.employmentId,
      });

      expect(changed.ok).toBe(false);
    }));
});
