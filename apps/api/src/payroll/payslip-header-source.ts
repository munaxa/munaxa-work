import type {
  Bilingual,
  PayslipHeader,
  PayslipHeaderAnswer,
  PayslipHeaderPort,
  PayslipHeaderRequest,
} from '@work/payroll';
import { runWithServiceGrant, type HandlerFailure, type Query, type Result } from '@work/kernel';

import type { Asking } from './asking.js';

/**
 * The employee details printed on a payslip (owner, 8 Dec 2026): employee number, name, hiring
 * date, department, position, work site and days attended, and the company's registered name.
 *
 * Each is read from the module that owns it, as at the end of the pay month, inside one **bounded
 * service grant** (ADR-0043): reading a payslip must not make its reader a reader of the employment
 * register, the people register or the attendance log. Payroll asks, and never tells; `Asking` has
 * no way to send a command.
 *
 * `attendance.policy.manage` is in the grant only because the work-site list is published behind
 * it; it is used for that one read and nothing else. Every read that fails leaves its detail blank.
 */

const PERMITS = [
  'employment.employment.read',
  'people.person.read',
  'organization.unit.read',
  'organization.position.read',
  'organization.legal-entity.read',
  'attendance.read',
  'attendance.policy.manage',
  'compensation.read',
] as const;

/** Units are listed a page at a time; a tenant with more than this many is not searched further. */
const UNIT_PAGES = 10;
const UNIT_PAGE_SIZE = 200;

interface EmploymentAnswer {
  readonly employmentNumber: string;
  readonly personName?: Bilingual;
  readonly originalHireDate: string;
  readonly assignment?: { readonly unitId: string; readonly positionId?: string };
}

interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total?: number;
}

interface DayAnswer {
  readonly workedMinutes: number;
}

interface WorkSitesAnswer {
  readonly sites: readonly { readonly id: string; readonly name: string }[];
  readonly rules: readonly {
    readonly employmentId: string;
    readonly mode: string;
    readonly siteId?: string;
  }[];
}

const asOfInstant = (civilDate: string): Date => new Date(`${civilDate}T00:00:00.000Z`);

export class PayslipHeaderSource implements PayslipHeaderPort {
  public constructor(private readonly dispatcher: Asking) {}

  public headerFor(request: PayslipHeaderRequest): Promise<PayslipHeaderAnswer> {
    return runWithServiceGrant(
      {
        module: 'payroll',
        operation: 'payroll.payslip-document',
        permits: [...PERMITS],
        reason: 'reading the employee details printed on a payslip',
      },
      () => this.read(request),
    );
  }

  private async read(request: PayslipHeaderRequest): Promise<PayslipHeaderAnswer> {
    const [employment, company, attendedDays, site, componentNames] = await Promise.all([
      this.employment(request),
      this.companyName(request.legalEntityId),
      this.attendedDays(request),
      this.site(request.employmentId),
      this.componentNames(request.componentCodes),
    ]);
    const [department, position] = await Promise.all([
      employment?.assignment === undefined
        ? undefined
        : this.unitName(employment.assignment.unitId),
      employment?.assignment?.positionId === undefined
        ? undefined
        : this.positionTitle(employment.assignment.positionId),
    ]);
    const header: PayslipHeader = {
      ...definedOnly({
        companyName: company,
        employmentNumber: employment?.employmentNumber,
        employeeName: employment?.personName,
        hireDate: employment?.originalHireDate,
        department,
        position,
        attendedDays,
      }),
      ...site,
    };
    return { header, componentNames };
  }

  private async employment(request: PayslipHeaderRequest): Promise<EmploymentAnswer | undefined> {
    return answerOf(
      await this.ask<{ readonly employment: EmploymentAnswer }>({
        queryName: 'employment.read-employment',
        employmentId: request.employmentId,
        asOf: asOfInstant(request.periodEnd),
      }),
    )?.employment;
  }

  private async companyName(legalEntityId: string): Promise<Bilingual | undefined> {
    const listed = answerOf(
      await this.ask<readonly { readonly id: string; readonly registeredName: Bilingual }[]>({
        queryName: 'organization.list-legal-entities',
      }),
    );
    return listed?.find((entity) => entity.id === legalEntityId)?.registeredName;
  }

  private async unitName(unitId: string): Promise<Bilingual | undefined> {
    for (let page = 1; page <= UNIT_PAGES; page += 1) {
      const listed = answerOf(
        await this.ask<Paged<{ readonly id: string; readonly name: Bilingual }>>({
          queryName: 'organization.list-units',
          page,
          size: UNIT_PAGE_SIZE,
        }),
      );
      if (listed === undefined) return undefined;
      const found = listed.items.find((unit) => unit.id === unitId);
      if (found !== undefined) return found.name;
      if (listed.items.length < UNIT_PAGE_SIZE) return undefined;
    }
    return undefined;
  }

  private async positionTitle(positionId: string): Promise<Bilingual | undefined> {
    const listed = answerOf(
      await this.ask<Paged<{ readonly id: string; readonly title: Bilingual }>>({
        queryName: 'organization.list-positions',
        positionId,
      }),
    );
    return listed?.items.find((position) => position.id === positionId)?.title;
  }

  /** Days of the month with any time worked; a month has at most 31, so one page holds them. */
  private async attendedDays(request: PayslipHeaderRequest): Promise<number | undefined> {
    const days = answerOf(
      await this.ask<Paged<DayAnswer>>({
        queryName: 'attendance.search-days',
        employmentId: request.employmentId,
        fromDate: request.periodStart,
        toDate: request.periodEnd,
        size: 100,
      }),
    );
    return days?.items.filter((day) => day.workedMinutes > 0).length;
  }

  private async site(
    employmentId: string,
  ): Promise<{ readonly workSite?: string; readonly remote?: boolean }> {
    const listed = answerOf(
      await this.ask<WorkSitesAnswer>({ queryName: 'attendance.list-work-sites' }),
    );
    const rule = listed?.rules.find((held) => held.employmentId === employmentId);
    if (rule === undefined) return {};
    if (rule.mode === 'remote') return { remote: true };
    const name = listed?.sites.find((held) => held.id === rule.siteId)?.name;
    return name === undefined ? {} : { workSite: name };
  }

  private async componentNames(
    codes: readonly string[],
  ): Promise<Readonly<Record<string, Bilingual>>> {
    if (codes.length === 0) return {};
    const listed = answerOf(
      await this.ask<{
        readonly items: readonly { readonly code: string; readonly name: Bilingual }[];
      }>({ queryName: 'compensation.components' }),
    );
    const wanted = new Set(codes);
    return Object.fromEntries(
      (listed?.items ?? [])
        .filter((component) => wanted.has(component.code))
        .map((component) => [component.code, component.name]),
    );
  }

  private async ask<TResult>(
    query: Query & Readonly<Record<string, unknown>>,
  ): Promise<Result<TResult, HandlerFailure> | undefined> {
    try {
      return await this.dispatcher.ask<TResult>(query);
    } catch {
      return undefined;
    }
  }
}

const answerOf = <TResult>(
  result: Result<TResult, HandlerFailure> | undefined,
): TResult | undefined => (result?.ok === true ? result.value : undefined);

const definedOnly = <TValue extends Record<string, unknown>>(value: TValue): Partial<TValue> =>
  Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<TValue>;
