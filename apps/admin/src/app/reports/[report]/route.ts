import { buildReport } from '../../../reports/build';
import { isReportId, reportById, type ReportId } from '../../../reports/catalogue';
import { companyToday } from '../../../reports/dates';
import { fileNameOf, parseRequest, type ReportRequest } from '../../../reports/request';
import { ReportRefused } from '../../../reports/sources';
import { writeXlsx, XLSX_TYPE } from '../../../reports/xlsx';
import { isLanguage, translator, type Language } from '../../../shell/locale';
import { currentProfile, holds, nameIn } from '../../../shell/session-profile';

/**
 * One report, as an Excel file (owner ask, 7 Dec 2026).
 *
 * Asked for by the Reports page's Download button. The report is built here, on the portal's
 * server, from the Work API read **as the signed-in person**: the portal has no credential of its
 * own. A person without the report's export permission, or whom the API refuses, is sent back to
 * the Reports page with a sentence saying why; nothing is ever half-written into a file.
 */

const back = (language: Language, id: string, problem: string): Response =>
  new Response(null, {
    status: 303,
    headers: {
      location: `/reports?lang=${language}&problem=${encodeURIComponent(problem)}&report=${encodeURIComponent(id)}`,
      'cache-control': 'no-store',
    },
  });

const NOT_FOUND = (): Response =>
  new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });

const valueOf = (query: URLSearchParams, name: string): string | undefined =>
  query.get(name) ?? undefined;

const languageOf = (query: URLSearchParams, name = 'lang'): Language => {
  const asked = valueOf(query, name);
  return isLanguage(asked) ? asked : 'en';
};

/** The file's own language (owner, 13 Dec 2026), which may differ from the page's. */
const fileLanguageOf = (query: URLSearchParams, page: Language): Language =>
  query.has('file') ? languageOf(query, 'file') : page;

const fileResponse = (bytes: Uint8Array, name: string): Response =>
  new Response(bytes.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      'content-type': XLSX_TYPE,
      'content-disposition': `attachment; filename="${name}"`,
      'content-length': String(bytes.length),
      'cache-control': 'no-store, private',
      'x-content-type-options': 'nosniff',
    },
  });

const make = async (id: ReportId, request: ReportRequest, page: Language): Promise<Response> => {
  try {
    const bytes = writeXlsx(await buildReport(id, request));
    return fileResponse(bytes, fileNameOf(id, request.from, request.to));
  } catch (error) {
    return back(page, id, error instanceof ReportRefused ? error.reason : 'unavailable');
  }
};

/** A request another site started. Browsers that do not send the header are let through. */
const isCrossSite = (request: Request): boolean => {
  const site = request.headers.get('sec-fetch-site');
  return site === 'cross-site' || site === 'same-site';
};

export const GET = async (
  request: Request,
  { params }: { readonly params: Promise<{ readonly report: string }> },
): Promise<Response> => {
  const { report: id } = await params;
  const query = new URL(request.url).searchParams;
  const language = languageOf(query);
  if (!isReportId(id)) return NOT_FOUND();
  // Only from Munaxa's own pages: another site may not make a signed-in browser build reports.
  if (isCrossSite(request)) return NOT_FOUND();
  const report = reportById(id);

  const profile = await currentProfile();
  if (profile === undefined) return back(language, id, 'unauthenticated');
  if (!holds(profile, report.permission)) return back(language, id, 'forbidden');

  const today = companyToday();
  const parsed = parseRequest(
    report,
    {
      from: valueOf(query, 'from'),
      to: valueOf(query, 'to'),
      asOf: valueOf(query, 'asOf'),
      unit: valueOf(query, 'unit'),
      run: valueOf(query, 'run'),
      employee: valueOf(query, 'employee'),
      leaveType: valueOf(query, 'leaveType'),
    },
    today,
  );
  if (parsed.kind === 'problem') return back(language, id, parsed.problem);

  const file = fileLanguageOf(query, language);
  const company = nameIn(profile.organizationName, file);
  const { kind: _kind, ...chosen } = parsed;
  return make(
    id,
    {
      language: file,
      t: translator(file),
      today,
      ...chosen,
      ...(company === undefined ? {} : { company }),
    },
    language,
  );
};

export const dynamic = 'force-dynamic';
