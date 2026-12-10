/**
 * An amount as people read it: thousands grouped with commas and the currency after it,
 * "900.000 JOD" (not "900,000 JOD"). Works on the decimal string, never a JavaScript number, so no
 * fils is lost; an amount that is not a plain decimal is shown as it came. The same rule as the
 * employee website's payslips.
 */
export const moneyText = (amount: string | undefined, currency: string | undefined): string => {
  if (amount === undefined || amount === '') return '—';
  const match = /^(-?)(\d+)(\.\d+)?$/.exec(amount.trim());
  const grouped =
    match === null
      ? amount
      : `${match[1] ?? ''}${(match[2] ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${match[3] ?? ''}`;

  return currency === undefined || currency === '' ? grouped : `${grouped} ${currency}`;
};
