import type { MoneyView } from '@work/loans/contracts';

/**
 * An amount from minor units, exactly: `{ amountMinor: "1500250", exponent 3 }` is `1,500.250 JOD`.
 * No float touches it.
 */
export const moneyText = (money: MoneyView | undefined): string => {
  if (money === undefined) return '—';
  const digits = money.amountMinor.replace(/^-/, '').padStart(money.currencyExponent + 1, '0');
  const whole = digits.slice(0, digits.length - money.currencyExponent);
  const fraction = digits.slice(digits.length - money.currencyExponent);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${grouped}${fraction === '' ? '' : `.${fraction}`} ${money.currencyCode}`;
};

/** `2027-01` as the month's name in the reader's language. */
export const monthText = (month: string, language: 'en' | 'ar'): string => {
  const [year, number] = month.split('-').map(Number);
  if (year === undefined || number === undefined || Number.isNaN(year) || Number.isNaN(number)) {
    return month;
  }
  return new Date(Date.UTC(year, number - 1, 1)).toLocaleDateString(
    language === 'ar' ? 'ar' : 'en-GB',
    { month: 'long', year: 'numeric', timeZone: 'UTC' },
  );
};
