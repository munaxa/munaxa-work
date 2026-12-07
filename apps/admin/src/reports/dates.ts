/** Today in the company's time zone (Amman), as `YYYY-MM-DD`: the date HR means by "today". */
export const companyToday = (at: Date = new Date(), zone = 'Asia/Amman'): string => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: zone,
    }).format(at);
  } catch {
    return at.toISOString().slice(0, 10);
  }
};
