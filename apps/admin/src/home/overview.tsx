/**
 * How Home says today's date (owner Home redesign, 13 Dec 2026): in the company's time zone, in the
 * reader's language. The 10 Dec welcome card and screen tiles left Home with the banner; the menu
 * already lists every screen the reader can open.
 */

/** A `YYYY-MM-DD` day as the reader reads a date: weekday, day, month and year. */
export const dayInWords = (day: string, language: string): string =>
  new Intl.DateTimeFormat(language === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));
