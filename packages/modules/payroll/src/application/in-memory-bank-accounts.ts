import type { BankAccountRecord, BankAccountStore } from './bank-account-port.js';

/** The bank account table in memory: append-only, one row per version, like the table. */
export const inMemoryBankAccounts = (): BankAccountStore => {
  const records: BankAccountRecord[] = [];
  const historyOf = (employmentId: string): BankAccountRecord[] =>
    records
      .filter((held) => held.employmentId === employmentId)
      .sort((a, b) => b.accountVersion - a.accountVersion);

  return {
    current: (_transaction, employmentId) => Promise.resolve(historyOf(employmentId)[0]),
    currentFor: (_transaction, employmentIds) =>
      Promise.resolve(
        new Map(
          employmentIds.flatMap((id) => {
            const latest = historyOf(id)[0];
            return latest === undefined ? [] : [[id, latest] as const];
          }),
        ),
      ),
    history: (_transaction, employmentId) => Promise.resolve(historyOf(employmentId)),
    append: (_transaction, record) => {
      const taken = records.some(
        (held) =>
          held.employmentId === record.employmentId &&
          held.accountVersion === record.accountVersion,
      );
      if (!taken) records.push(record);
      return Promise.resolve(!taken);
    },
  };
};
