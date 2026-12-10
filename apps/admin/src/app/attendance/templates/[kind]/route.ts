import { templateOf } from '../../../../attendance/import-template';
import { writeXlsx, XLSX_TYPE } from '../../../../reports/xlsx';
import { isLanguage } from '../../../../shell/locale';

/**
 * The fill-in templates for Shifts and rota's two imports (owner, 10 Dec 2026: "add a template to
 * download then fill then import"): `punches` and `rota`. Headings and a short how-to only, no
 * company data, so the file is the same for everyone who opens it.
 */
export const GET = (
  request: Request,
  { params }: { params: Promise<{ kind: string }> },
): Promise<Response> =>
  params.then(({ kind }) => {
    const asked = new URL(request.url).searchParams.get('lang') ?? undefined;
    const language = isLanguage(asked) ? asked : 'en';
    const book = templateOf(kind, language);
    if (book === undefined) {
      return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
    }
    const bytes = writeXlsx(book);
    return new Response(bytes.buffer as ArrayBuffer, {
      status: 200,
      headers: {
        'content-type': XLSX_TYPE,
        'content-disposition': `attachment; filename="munaxa-${kind}-template.xlsx"`,
        'content-length': String(bytes.length),
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  });
