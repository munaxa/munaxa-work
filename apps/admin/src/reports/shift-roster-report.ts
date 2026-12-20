import type { PlanView, ShiftView } from '@work/attendance/contracts';

import { headingOf, personCells, personColumns, reportTitle, sheetTitle } from './cells';
import type { ReportRequest } from './request';
import { employmentInScope, must, workforceFor } from './sources';
import type { CellValue, Column, Sheet } from './xlsx';

/**
 * Shift roster (owner test 20 Dec 2026, "Both"): the month grid HR keeps in Excel, one row per
 * person (employee number, name, department), one column per day holding the shift's name or Off,
 * then how many days of each shift and how many off. The same layout the rota import reads back,
 * so a month can be downloaded, changed and imported again.
 *
 * Built from Attendance's plan (rota days first, then the assigned rota), read with the reader's
 * own sign-in and its export permission. At most one month.
 */

const OFF_KINDS = new Set(['rest', 'holiday']);

const dayNumber = (date: string): string => String(Number.parseInt(date.slice(8, 10), 10));

const datesOf = (from: string, to: string): string[] => {
  const dates = datesOf(from, to);
  return dates;
};

const totalColumns = (t: ReportRequest['t'], totals: readonly string[]): Column[] =>
  totals.map((name) => ({
    header: `${t('admin.reports.column.daysOf')} ${name}`,
    kind: 'integer' as const,
  }));

export const shiftRoster = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t, from, to, language } = request;
  const [plan, shifts, workforce] = await Promise.all([
    must<PlanView>(`/attendance/plan?from=${from}&to=${to}`),
    must<readonly ShiftView[]>('/attendance/shifts'),
    workforceFor(request, to),
  ]);
  const nameOf = new Map(
    shifts.map((shift) => [shift.shiftId, language === 'ar' ? shift.name.ar : shift.name.en]),
  );
  const off = t('admin.reports.value.off');
  const dates = datesOf(from, to);
  const cellOf = (
    day: { readonly kind: string; readonly shiftId?: string } | undefined,
  ): string => {
    if (day === undefined || day.kind === 'unscheduled') return '';
    if (day.kind === 'shift') return nameOf.get(day.shiftId ?? '') ?? '';
    if (OFF_KINDS.has(day.kind)) return off;
    return t(`admin.reports.value.planKind.${day.kind}`);
  };
  const people = plan.people
    .filter((person) => employmentInScope(workforce, person.employmentId))
    .map((person) => {
      const byDate = new Map(person.days.map((day) => [day.date, day] as const));
      return {
        employmentId: person.employmentId,
        cells: dates.map((date) => cellOf(byDate.get(date))),
      };
    })
    .filter((person) => person.cells.some((cell) => cell !== ''));
  // One total column per shift the month uses, in the order they first appear, then Off.
  const used = [
    ...new Set(people.flatMap((person) => person.cells.filter((c) => c !== '' && c !== off))),
  ];
  const totals = [...used, off];
  const number = (id: string): string => workforce.byEmployment.get(id)?.number ?? id;
  const columns: Column[] = [
    ...personColumns(t),
    ...dates.map((date) => ({ header: dayNumber(date), width: 7 })),
    ...totalColumns(t, totals),
  ];
  const rows: CellValue[][] = people
    .sort((a, b) => number(a.employmentId).localeCompare(number(b.employmentId)))
    .map((person) => [
      ...personCells(workforce.byEmployment.get(person.employmentId), person.employmentId),
      ...person.cells,
      ...totals.map((name) => person.cells.filter((cell) => cell === name).length),
    ]);
  return [
    {
      name: sheetTitle(t, 'shiftRoster'),
      heading: headingOf(request, reportTitle(t, 'shift-roster'), { workforce }),
      columns,
      rows,
    },
  ];
};
