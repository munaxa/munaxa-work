import type {
  ProvidentFundRecord,
  ProvidentFundStore,
  ProvidentMemberRecord,
} from './provident-fund-port.js';

/** The provident fund tables in memory: append-only, one row per version, like the tables. */
export const inMemoryProvidentFunds = (): ProvidentFundStore => {
  const terms: ProvidentFundRecord[] = [];
  const members: ProvidentMemberRecord[] = [];
  const latestOf = (employmentId: string): ProvidentMemberRecord | undefined =>
    members
      .filter((held) => held.employmentId === employmentId)
      .sort((a, b) => b.memberVersion - a.memberVersion)[0];
  const latestAll = (): ProvidentMemberRecord[] =>
    [...new Set(members.map((held) => held.employmentId))].flatMap((id) => {
      const latest = latestOf(id);
      return latest === undefined ? [] : [latest];
    });

  return {
    fundHistory: () => Promise.resolve([...terms].sort((a, b) => b.fundVersion - a.fundVersion)),
    appendFund: (_transaction, record) => {
      const taken = terms.some((held) => held.fundVersion === record.fundVersion);
      if (!taken) terms.push(record);
      return Promise.resolve(!taken);
    },
    membersFor: (_transaction, employmentIds) =>
      Promise.resolve(
        new Map(
          employmentIds.flatMap((id) => {
            const latest = latestOf(id);
            return latest === undefined ? [] : [[id, latest] as const];
          }),
        ),
      ),
    membershipHistory: (_transaction, employmentIds) =>
      Promise.resolve(
        new Map(
          employmentIds.map(
            (id) =>
              [
                id,
                members
                  .filter((held) => held.employmentId === id)
                  .sort((a, b) => b.memberVersion - a.memberVersion),
              ] as const,
          ),
        ),
      ),
    members: (_transaction, limit) => Promise.resolve(latestAll().slice(0, limit)),
    memberChanges: (_transaction, limit) =>
      Promise.resolve(
        [...members]
          .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime())
          .slice(0, limit),
      ),
    appendMember: (_transaction, record) => {
      const taken = members.some(
        (held) =>
          held.employmentId === record.employmentId && held.memberVersion === record.memberVersion,
      );
      if (!taken) members.push(record);
      return Promise.resolve(!taken);
    },
  };
};
