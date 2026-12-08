import { apiFile } from '../../../shell/api';

/** The company logo printed on the reader's payslips (8 Dec 2026). The API decides; 404 else. */
export const GET = (): Promise<Response> => apiFile('/me/payroll/company-logo');

export const dynamic = 'force-dynamic';
