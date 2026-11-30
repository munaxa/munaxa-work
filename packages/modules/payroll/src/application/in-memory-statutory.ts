import type { StatutoryProfileRecord } from '../domain/statutory-profile.js';
import type { StatutoryProfileStore } from './payroll-ports.js';

/**
 * The in-memory statutory profile store: append-only like the table, refusing a version that
 * already exists exactly as the unique index does.
 */
export const inMemoryStatutoryProfiles = (): StatutoryProfileStore => {
  const records: StatutoryProfileRecord[] = [];

  const latest = (employmentId: string, countryCode: string): StatutoryProfileRecord | undefined =>
    records
      .filter((held) => held.employmentId === employmentId && held.countryCode === countryCode)
      .sort((a, b) => b.profileVersion - a.profileVersion)[0];

  return {
    current: (_transaction, employmentId, countryCode) =>
      Promise.resolve(latest(employmentId, countryCode)),

    currentFor: (_transaction, employmentIds) => {
      const byEmployment = new Map<string, StatutoryProfileRecord[]>();

      for (const employmentId of employmentIds) {
        const countries = new Set(
          records.filter((held) => held.employmentId === employmentId).map((r) => r.countryCode),
        );
        const current = [...countries]
          .map((country) => latest(employmentId, country))
          .filter((held): held is StatutoryProfileRecord => held !== undefined);

        if (current.length > 0) byEmployment.set(employmentId, current);
      }
      return Promise.resolve(
        new Map(
          [...byEmployment].map(([id, held]) => [
            id,
            held.map(({ countryCode, profileVersion, profile }) => ({
              countryCode,
              profileVersion,
              profile,
            })),
          ]),
        ),
      );
    },

    append: (_transaction, record) => {
      const taken = records.some(
        (held) =>
          held.employmentId === record.employmentId &&
          held.countryCode === record.countryCode &&
          held.profileVersion === record.profileVersion,
      );

      if (!taken) records.push(record);
      return Promise.resolve(!taken);
    },
  };
};
