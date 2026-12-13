import {
  Dispatcher,
  currentContext,
  isSystemContext,
  runInContext,
  uuidV7,
  type PermissionChecker,
} from '@work/kernel';
import { InMemoryUnitOfWork } from '@work/testing';

import { leaveModule } from './leave-module.js';
import { inMemoryLeaveStores } from './in-memory-definitions.js';
import { ALL_LEAVE_PERMISSIONS } from './leave-permissions.js';
import type {
  Clock,
  EmploymentDirectoryPort,
  EmploymentForLeave,
  LeaveStores,
  WorkingDayPort,
  WorkingDays,
} from './leave-ports.js';
import type { ApprovalCover, EmploymentSummary, LeaveAudiencePort } from './leave-audience-port.js';
import type { LeaveDependencies } from './leave-dependencies.js';
import type { WorkingCalendar, WorkingCalendarPort } from './working-calendar-fallback.js';
import { datesBetween } from '../domain/leave-year.js';

/**
 * The harness every application suite in this module builds on, and the two cross-module fakes.
 *
 * The fakes are **exported from the package**, deliberately and under names that cannot be mistaken
 * for production code: the API's endpoint tests need the same stores and the same fakes this
 * module's own tests use, and a fake duplicated in two packages is a fake that will drift from the
 * real thing in one of them.
 *
 * `FakeAttendance` answers `known: false` **until it is told otherwise**, which is the honest
 * default and the one a `working_days` policy is refused against. A fake that answered "Monday to
 * Friday" by default would make every duration test pass against a working week no customer
 * configured.
 */

export class FakeEmployment implements EmploymentDirectoryPort {
  private readonly employments = new Map<string, EmploymentForLeave>();

  public add(employment: EmploymentForLeave): string {
    this.employments.set(employment.employmentId, employment);
    return employment.employmentId;
  }

  /** A serviceable employment with sensible dates, for a test that does not care about them. */
  public addOne(overrides: Partial<EmploymentForLeave> = {}): string {
    return this.add({
      employmentId: overrides.employmentId ?? uuidV7(),
      status: 'active',
      startDate: '2020-01-01',
      workingHoursPerWeek: 40,
      ...overrides,
    });
  }

  public find(employmentId: string): Promise<EmploymentForLeave | undefined> {
    return Promise.resolve(this.employments.get(employmentId));
  }

  public activeEmployments(limit: number): Promise<readonly EmploymentForLeave[]> {
    return Promise.resolve([...this.employments.values()].slice(0, limit));
  }
}

/**
 * Attendance's working-day read, faked.
 *
 * Starts as **unknown**, so a suite that forgets to configure a pattern gets the refusal rather
 * than a silently invented working week (§19).
 */
export class FakeAttendance implements WorkingDayPort {
  private answer: WorkingDays = { known: false };

  /** Marks a set of dates as expected working days of a stated length. */
  public expects(dates: readonly string[], minutes = 480, zone = 'Asia/Amman'): void {
    this.answer = {
      known: true,
      days: dates.map((onDate) => ({
        onDate,
        expected: true,
        expectedMinutes: minutes,
        dayKind: 'working',
        zone,
      })),
    };
  }

  /** Marks dates as known but *not* worked — a rest day, a public holiday. */
  public rests(dates: readonly string[], dayKind = 'rest', zone = 'Asia/Amman'): void {
    const known = this.answer.known ? this.answer.days : [];

    this.answer = {
      known: true,
      days: [
        ...known,
        ...dates.map((onDate) => ({
          onDate,
          expected: false,
          expectedMinutes: 0,
          dayKind,
          zone,
        })),
      ],
    };
  }

  public unknown(): void {
    this.answer = { known: false };
  }

  /** Reachable, but nothing rostered or scheduled on these dates: what a new tenant sees. */
  public unscheduled(dates: readonly string[]): void {
    this.answer = {
      known: true,
      days: dates.map((onDate) => ({
        onDate,
        expected: false,
        expectedMinutes: 0,
        dayKind: 'unscheduled',
        zone: 'UTC',
      })),
    };
  }

  public expectedWorkingDays(
    _employmentId: string,
    from: string,
    to: string,
  ): Promise<WorkingDays> {
    if (!this.answer.known) return Promise.resolve({ known: false });

    return Promise.resolve({
      known: true,
      days: this.answer.days.filter((day) => day.onDate >= from && day.onDate <= to),
    });
  }
}

/**
 * Who "me" and "my team" are, faked by actor.
 *
 * The production adapter resolves the authenticated membership through Identity and Employment; this
 * one maps the context's actor to an employment and an employment to its line manager, which is the
 * whole of what the self-service handlers are allowed to know. An actor nobody registered is nobody.
 */
export class FakeAudience implements LeaveAudiencePort {
  private readonly employmentOf = new Map<string, string>();
  private readonly managerOf = new Map<string, string>();
  /** Approver job to its stand-in's job and the end of the cover. */
  private readonly coverOf = new Map<string, ApprovalCover>();

  public covers(standIn: string, approver: string, effectiveTo: Date): void {
    this.coverOf.set(approver, { employmentId: standIn, effectiveTo });
  }

  public async coveringFor(): Promise<readonly ApprovalCover[]> {
    const own = await this.ownEmployment();
    return [...this.coverOf.entries()]
      .filter(([, cover]) => cover.employmentId === own)
      .map(([approver, cover]) => ({ employmentId: approver, effectiveTo: cover.effectiveTo }));
  }

  public standInFor(approver: string): Promise<ApprovalCover | undefined> {
    return Promise.resolve(this.coverOf.get(approver));
  }

  public employs(actor: string, employmentId: string): void {
    this.employmentOf.set(actor, employmentId);
  }

  public reportsTo(employmentId: string, managerEmploymentId: string): void {
    this.managerOf.set(employmentId, managerEmploymentId);
  }

  public ownEmployment(): Promise<string | undefined> {
    const context = currentContext();

    if (context === undefined || isSystemContext(context) || !('actor' in context)) {
      return Promise.resolve(undefined);
    }
    return Promise.resolve(this.employmentOf.get(context.actor));
  }

  public async teamEmployments(): Promise<readonly string[]> {
    const own = await this.ownEmployment();

    if (own === undefined) return [];
    return [...this.managerOf.entries()]
      .filter(([, manager]) => manager === own)
      .map(([employmentId]) => employmentId);
  }

  public lineManagerOf(employmentId: string): Promise<string | undefined> {
    return Promise.resolve(this.managerOf.get(employmentId));
  }

  public describe(employmentIds: readonly string[]): Promise<readonly EmploymentSummary[]> {
    return Promise.resolve(
      employmentIds.map((employmentId) => ({
        employmentId,
        employmentNumber: `E-${employmentId.slice(-4)}`,
        name: { en: `Person ${employmentId.slice(-4)}` },
      })),
    );
  }
}

/** Organization's working calendar, faked: one ordinary week plus dated holidays, or none. */
export class FakeWorkingCalendar implements WorkingCalendarPort {
  private week: readonly number[] | undefined;
  private readonly holidays = new Set<string>();
  public readonly askedFor: (string | undefined)[] = [];

  /** ISO weekdays, Monday 1 to Sunday 7. */
  public works(isoWeekdays: readonly number[]): void {
    this.week = isoWeekdays;
  }

  public holiday(onDate: string): void {
    this.holidays.add(onDate);
  }

  public calendarFor(
    unitId: string | undefined,
    from: string,
    to: string,
  ): Promise<WorkingCalendar | undefined> {
    this.askedFor.push(unitId);
    const week = this.week;

    if (week === undefined) return Promise.resolve(undefined);
    return Promise.resolve({
      zone: 'Asia/Amman',
      workingDaysPerWeek: week.length,
      days: datesBetween(from, to).map((onDate) => {
        const weekday = new Date(`${onDate}T00:00:00Z`).getUTCDay() || 7;
        const holiday = this.holidays.has(onDate);
        const working = !holiday && week.includes(weekday);

        return { onDate, working, kind: holiday ? 'holiday' : working ? 'working' : 'rest' };
      }),
    });
  }
}

/** A clock that does not move unless a test moves it. */
export class FixedClock implements Clock {
  public constructor(private instant: Date) {}

  public now(): Date {
    return this.instant;
  }

  public set(instant: Date): void {
    this.instant = instant;
  }
}

export interface Harness {
  readonly dispatcher: Dispatcher;
  readonly stores: LeaveStores;
  readonly employment: FakeEmployment;
  readonly attendance: FakeAttendance;
  readonly calendar: FakeWorkingCalendar;
  readonly audience: FakeAudience;
  readonly clock: FixedClock;
  readonly dependencies: LeaveDependencies;
  readonly tenantId: string;
  as<TResult>(actor: string, work: () => Promise<TResult>): Promise<TResult>;
}

const permitting = (...granted: readonly string[]): PermissionChecker => ({
  holds: (permission) => Promise.resolve(granted.includes(permission)),
});

export const harnessFor = (
  options: { readonly permissions?: readonly string[]; readonly now?: Date } = {},
): Harness => {
  const tenantId = uuidV7();
  const clock = new FixedClock(options.now ?? new Date('2026-06-15T09:00:00Z'));
  const employment = new FakeEmployment();
  const attendance = new FakeAttendance();
  const audience = new FakeAudience();
  const calendar = new FakeWorkingCalendar();
  const dependencies: LeaveDependencies = {
    unitOfWork: new InMemoryUnitOfWork(tenantId),
    stores: inMemoryLeaveStores(),
    employment,
    workingDays: attendance,
    workingCalendar: calendar,
    audience,
    clock,
  };
  const dispatcher = new Dispatcher(permitting(...(options.permissions ?? ALL_LEAVE_PERMISSIONS)));
  const module = leaveModule(dependencies);

  for (const handler of module.commands ?? []) dispatcher.registerCommand(handler);
  for (const handler of module.queries ?? []) dispatcher.registerQuery(handler);

  return {
    dispatcher,
    stores: dependencies.stores,
    employment,
    attendance,
    calendar,
    audience,
    clock,
    dependencies,
    tenantId,
    as: (actor, work) => runInContext({ tenantId, correlationId: uuidV7(), actor }, work),
  };
};
