import type { Workbook } from '../reports/xlsx';
import { translator, type Language } from '../shell/locale';

/**
 * The two fill-in templates (owner pick 10 Dec 2026, "Both"). The first column's heading is what
 * the import looks for, so the how-to lines above the table can say anything; the table itself
 * starts empty, so an example can never be imported by mistake.
 */

const KINDS = ['punches', 'rota'] as const;
type TemplateKind = (typeof KINDS)[number];

const COLUMNS: Readonly<Record<TemplateKind, readonly string[]>> = {
  punches: ['employeeNumber', 'date', 'time', 'inOrOut'],
  rota: ['employeeNumber', 'date', 'shiftOrDay'],
};

export const templateOf = (kind: string, language: Language): Workbook | undefined => {
  const chosen = KINDS.find((one) => one === kind);
  if (chosen === undefined) return undefined;
  const t = translator(language);
  const prefix = `admin.attendanceImport.template.${chosen}`;
  return {
    rightToLeft: language === 'ar',
    author: 'Munaxa Work',
    sheets: [
      {
        name: t(`${prefix}.sheet`),
        heading: [t(`${prefix}.title`), t(`${prefix}.how`), t(`${prefix}.example`)],
        columns: COLUMNS[chosen].map((column) => ({
          header: t(`admin.attendanceImport.column.${column}`),
          kind: 'text' as const,
          width: 22,
        })),
        rows: [],
      },
    ],
  };
};
