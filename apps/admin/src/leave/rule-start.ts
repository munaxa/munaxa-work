/**
 * The day a new leave type's rule starts: 1 January of this year, the first day of the leave year
 * the rule itself uses (its leave year is left at the default, 1 January).
 *
 * It used to start today. Leave gives the yearly days to the people a rule covers on the first day
 * of the leave year, so a rule that started in December covered nobody already employed in
 * January: "Start a leave year" for this year gave existing staff 0 annual days (owner's full-month
 * test, 17 Dec 2026). New staff were covered from their first day, which hid it.
 */
export const ruleStartFor = (now: Date = new Date()): string => `${now.getUTCFullYear()}-01-01`;
