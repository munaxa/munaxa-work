/** Values the payroll setup forms derive on the server (walkthrough E16). */

/** A code Payroll accepts, from the English name: `monthly-staff`. */
export const codeFrom = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '') || 'payroll';

/** The first and last day of a `YYYY-MM` month, or undefined for anything else. */
export const monthBounds = (
  month: string,
): { readonly start: string; readonly end: string } | undefined => {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (match === null) return undefined;
  const year = Number(match[1]);
  const index = Number(match[2]);
  const last = new Date(Date.UTC(year, index, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
};
