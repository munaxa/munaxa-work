import type { CompensationComponentView } from '@work/compensation/contracts';

import { salaryTemplate } from '../../../compensation/salary-template';
import { writeXlsx, XLSX_TYPE } from '../../../reports/xlsx';
import { apiRead } from '../../../shell/api-request';
import { isLanguage } from '../../../shell/locale';

/**
 * The salary import template (owner test 20 Dec 2026). The pay items sheet is read with the
 * reader's own sign-in: somebody who may not read pay items gets the template without that list.
 */
export const GET = async (request: Request): Promise<Response> => {
  const asked = new URL(request.url).searchParams.get('lang') ?? undefined;
  const language = isLanguage(asked) ? asked : 'en';
  const items = await apiRead<{ readonly items: readonly CompensationComponentView[] }>(
    '/compensation/components',
  );
  const bytes = writeXlsx(salaryTemplate(language, items?.items ?? []));
  return new Response(bytes.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      'content-type': XLSX_TYPE,
      'content-disposition': 'attachment; filename="munaxa-salaries-template.xlsx"',
      'content-length': String(bytes.length),
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
};
