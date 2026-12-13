import type { ContractView } from '@work/employment/contracts';
import type { PersonProfileView } from '@work/people/contracts';

import { codeLabel, headingOf, personCells, personColumns, reportTitle, sheetTitle } from './cells';
import { profilesOf, type PeopleRead } from './people-reports';
import type { ReportRequest } from './request';
import { daysBetween } from './request';
import { allPages, must, scoped, workforceFor, type Employee, type Workforce } from './sources';
import type { Sheet } from './xlsx';

/**
 * Report 4: dates coming up in a window: probation ends, contract ends, identity documents and
 * filed documents that expire. Identity documents come from a person's file only for a reader
 * allowed that section; filed documents only for a reader allowed the document register.
 */

interface DocumentRow {
  readonly documentId: string;
  readonly ownerType: string;
  readonly ownerId: string;
  readonly title: Readonly<Record<string, string>>;
  readonly expiryDate?: { readonly gregorian: string };
}

export interface ComingRow {
  readonly employee: Employee;
  readonly what: string;
  readonly detail: string;
  readonly date: string;
}

interface Window {
  readonly request: ReportRequest;
  readonly byEmployment: ReadonlyMap<string, Employee>;
  readonly byPerson: ReadonlyMap<string, Employee>;
}

const within = (request: ReportRequest, date: string | undefined): date is string =>
  date !== undefined && date >= request.from && date <= request.to;

const isCurrent = (contract: ContractView, from: string): boolean =>
  contract.effectiveTo === undefined || String(contract.effectiveTo).slice(0, 10) > from;

const probationOpen = (contract: ContractView): boolean =>
  contract.probationOutcome !== 'passed' && contract.probationOutcome !== 'waived';

const contractRows = (w: Window, contracts: readonly ContractView[]): ComingRow[] => {
  const { t, from } = w.request;
  return contracts.flatMap((contract) => {
    const employee = w.byEmployment.get(contract.employmentId);
    if (employee === undefined || !isCurrent(contract, from)) return [];
    const detail = contract.contractNumber ?? '';
    const rows: ComingRow[] = [];
    if (within(w.request, contract.probationEndDate) && probationOpen(contract)) {
      rows.push({
        employee,
        what: t('admin.reports.coming.probation'),
        detail,
        date: contract.probationEndDate,
      });
    }
    if (within(w.request, contract.endDate)) {
      rows.push({
        employee,
        what: t('admin.reports.coming.contract'),
        detail,
        date: contract.endDate,
      });
    }
    return rows;
  });
};

const identifierRows = (w: Window, personId: string, profile: PersonProfileView): ComingRow[] => {
  const { t } = w.request;
  const employee = w.byPerson.get(personId);
  if (employee === undefined) return [];
  return (profile.identifiers ?? []).flatMap((identifier) => {
    if (identifier.withdrawn || !within(w.request, identifier.expiresOn)) return [];
    const kind = codeLabel(t, 'identifier', identifier.identifierType) ?? '';
    return [
      {
        employee,
        what: t('admin.reports.coming.identifier'),
        detail: `${kind} ${identifier.maskedValue}`.trim(),
        date: identifier.expiresOn,
      },
    ];
  });
};

const documentRows = (w: Window, documents: readonly DocumentRow[]): ComingRow[] => {
  const { t, language } = w.request;
  return documents.flatMap((document) => {
    const date = document.expiryDate?.gregorian;
    if (!within(w.request, date)) return [];
    const owners = document.ownerType === 'person' ? w.byPerson : w.byEmployment;
    const employee = owners.get(document.ownerId);
    if (employee === undefined) return [];
    const detail = document.title[language] ?? document.title['en'] ?? '';
    return [{ employee, what: t('admin.reports.coming.document'), detail, date }];
  });
};

/** Probation and contract ends and expiring documents in the window, also for Home. */
export const comingRows = async (
  request: ReportRequest,
  shared?: PeopleRead,
): Promise<{
  readonly workforce: Workforce;
  readonly rows: readonly ComingRow[];
  readonly complete: boolean;
}> => {
  const { from, to } = request;
  const [workforce, exported] = await Promise.all([
    shared?.workforce ?? workforceFor(request, from),
    must<{ readonly contracts: readonly ContractView[] }>(`/employments/export?asOf=${from}`),
  ]);
  const people = scoped(workforce).filter((employee) => employee.status !== 'ended');
  const w: Window = {
    request,
    byEmployment: new Map(people.map((p) => [p.employmentId, p])),
    byPerson: new Map(people.map((p) => [p.personId, p])),
  };
  const [profiles, documents] = await Promise.all([
    shared?.profiles ?? profilesOf(people).then((read) => read.profiles),
    allPages<DocumentRow>(`/documents?expiringOnOrBefore=${to}`, { required: false }),
  ]);
  const identifiersSeen = [...profiles.values()].some((p) => p.identifiers !== undefined);
  const rows = [
    ...contractRows(w, exported.contracts),
    ...[...profiles.entries()].flatMap(([personId, profile]) =>
      identifierRows(w, personId, profile),
    ),
    ...documentRows(w, documents?.items ?? []),
  ].sort(
    (a, b) => a.date.localeCompare(b.date) || a.employee.number.localeCompare(b.employee.number),
  );

  const complete = identifiersSeen && documents !== undefined;
  return { workforce, rows, complete };
};

export const comingDates = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const { workforce, rows, complete } = await comingRows(request);
  return [
    {
      name: sheetTitle(t, 'comingDates'),
      heading: headingOf(request, reportTitle(t, 'coming-dates'), {
        workforce,
        notes: complete ? [] : [t('admin.reports.heading.someWithheld')],
      }),
      columns: [
        ...personColumns(t),
        { header: t('admin.reports.column.what'), width: 24 },
        { header: t('admin.reports.column.detail'), width: 28 },
        { header: t('admin.reports.column.date'), kind: 'date' },
        { header: t('admin.reports.column.daysLeft'), kind: 'integer' },
      ],
      rows: rows.map((row) => [
        ...personCells(row.employee, row.employee.employmentId),
        row.what,
        row.detail,
        row.date,
        daysBetween(request.today, row.date),
      ]),
    },
  ];
};
