import { V1 } from './load-steps.mjs';

/**
 * The working week and public holidays Leave counts days against (demo dataset only). A tenant
 * that already keeps a calendar keeps it: the loader reuses its `company-week` (else the first one
 * it finds) and adds the holidays only to the calendar it created or to `company-week`, the one the
 * admin setup screen keeps (review L-2).
 */
export const calendarSteps = async ({ api, ensure, isPlanned, dataset }) => {
  const definition = dataset.calendar;
  if (definition === undefined) return;
  const { holidays, ...week } = definition;
  const calendars = await api.list(`${V1}/organization/calendars`);
  const existing = calendars.find((one) => one.code === week.code) ?? calendars[0];
  const calendar = await ensure(`working week ${week.code}`, {
    find: async () => existing,
    create: () =>
      api.post(`${V1}/organization/calendars`, { ...week, effectiveFrom: dataset.effectiveFrom }),
  });
  if (!calendar.created && calendar.record.code !== week.code) return;
  const calendarId = calendar.record.calendarId ?? calendar.record.id;
  const year = holidays.map((day) => day.onDate).sort();
  const days = isPlanned(calendar)
    ? []
    : ((await api.get(`${V1}/organization/working-calendar?from=${year[0]}&to=${year.at(-1)}`))
        ?.days ?? []);
  for (const holiday of holidays) {
    await ensure(`holiday ${holiday.onDate}`, {
      find: async () => days.find((day) => day.onDate === holiday.onDate && day.kind === 'holiday'),
      create: () =>
        api.post(`${V1}/organization/calendars/${calendarId}/days`, {
          ...holiday,
          kind: 'holiday',
        }),
    });
  }
};
