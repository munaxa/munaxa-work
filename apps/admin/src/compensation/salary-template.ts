import type { CompensationComponentView } from '@work/compensation/contracts';

import type { Workbook } from '../reports/xlsx';
import { translator, type Language } from '../shell/locale';

/**
 * The salary import template (owner test 20 Dec 2026): one sheet to fill (employee number, pay
 * item, amount, starts on), headings in the reader's language, and a second sheet listing the
 * company's pay items by the names the import accepts. No salaries are in the file.
 */

const COLUMNS = ['employeeNumber', 'payItem', 'amount', 'startsOn'] as const;

export const salaryTemplate = (
  language: Language,
  items: readonly CompensationComponentView[],
): Workbook => {
  const t = translator(language);
  return {
    rightToLeft: language === 'ar',
    author: 'Munaxa Work',
    sheets: [
      {
        name: t('admin.salaryImport.sheet'),
        heading: [
          t('admin.salaryImport.templateTitle'),
          t('admin.salaryImport.how'),
          t('admin.salaryImport.example'),
        ],
        columns: COLUMNS.map((column) => ({
          header: t(`admin.salaryImport.column.${column}`),
          kind: 'text' as const,
          width: 24,
        })),
        rows: [],
      },
      {
        name: t('admin.salaryImport.itemsSheet'),
        heading: [t('admin.salaryImport.itemsTitle')],
        columns: [
          { header: t('admin.salaryImport.column.nameEn'), kind: 'text' as const, width: 30 },
          { header: t('admin.salaryImport.column.nameAr'), kind: 'text' as const, width: 30 },
        ],
        rows: items
          .filter((item) => item.status === 'published' || item.status === 'active')
          .map((item) => [item.name.en, item.name.ar]),
      },
    ],
  };
};
