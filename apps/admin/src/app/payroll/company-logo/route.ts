import { passFile } from '../../../shell/api-file';

/**
 * The company logo printed on payslips (8 Dec 2026), for the payroll screens and the printed
 * payslip. Payroll answers 404 when none is set or the reader may not see it; the bytes pass
 * through as an image that is never cached or sniffed.
 */
export const GET = (): Promise<Response> => passFile('/payroll/company-logo');

export const dynamic = 'force-dynamic';
