'use server';

import { apiSend, apiUpload } from '../shell/api-write';
import { backOf } from '../shell/form-data';
import { finish } from '../shell/form-result';

/** Largest logo the API keeps (512 KB); checked here too so an oversized one says so at once. */
const LOGO_MAX_BYTES = 512 * 1024;

/**
 * The company logo on payslips (owner, 8 Dec 2026). Payroll checks the type against the bytes, the
 * size and `payroll.manage`; a file that is not a PNG or JPEG is refused there and the page says so.
 */
export const uploadCompanyLogo = async (form: FormData): Promise<void> => {
  const file = form.get('logo');
  const outcome =
    file instanceof File && file.size > 0 && file.size <= LOGO_MAX_BYTES
      ? await apiUpload('/payroll/company-logo', file)
      : ({
          kind: 'failed',
          status: 422,
          detail: 'logo: choose a PNG or JPEG of at most 512 KB',
        } as const);
  return finish(outcome, backOf(form), 'admin.result.companyLogoSaved');
};

export const removeCompanyLogo = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('DELETE', '/payroll/company-logo'),
    backOf(form),
    'admin.result.companyLogoRemoved',
  );
