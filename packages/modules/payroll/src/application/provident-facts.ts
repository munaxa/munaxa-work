import type { ProvidentFacts } from '../domain/payroll-snapshot.js';
import type { ProvidentFundRecord, ProvidentMemberRecord } from './provident-fund-port.js';

/**
 * Which fund terms and which membership a run uses for each employment (ADR-0100; security review
 * L-3, 12 Dec 2026). Both are read from the whole history, so a correction run for an earlier month
 * sees what applied then.
 *
 * **Terms**: the version with the latest `effectiveFrom` on or before the period's last day; when
 * two start on the same day, the higher version (the later correction) wins. A back-dated
 * correction therefore never hides a later change.
 *
 * **Membership**: versions are read newest first. The newest stands from its joining date on. An
 * older version still applies to dates before a newer one only when it is a finished stay (it has
 * a leaving date before the newer one's joining date): somebody who left and rejoined keeps the
 * earlier stay; a correction of an open membership replaces it. Joining or leaving during a month
 * counts the whole month, as a fund's monthly contribution usually does.
 */

type Period = { readonly periodStart: string; readonly periodEnd: string };

export const termsInForce = (
  terms: readonly ProvidentFundRecord[],
  periodEnd: string,
): ProvidentFundRecord | undefined =>
  terms
    .filter((record) => record.effectiveFrom <= periodEnd)
    .sort((a, b) =>
      a.effectiveFrom === b.effectiveFrom
        ? b.fundVersion - a.fundVersion
        : a.effectiveFrom < b.effectiveFrom
          ? 1
          : -1,
    )[0];

const overlaps = (member: ProvidentMemberRecord, period: Period): boolean =>
  member.joinedOn <= period.periodEnd &&
  (member.leftOn === undefined || member.leftOn >= period.periodStart);

export const membershipFor = (
  history: readonly ProvidentMemberRecord[],
  period: Period,
): ProvidentMemberRecord | undefined => {
  const newestFirst = [...history].sort((a, b) => b.memberVersion - a.memberVersion);
  let boundary: string | undefined;
  for (const member of newestFirst) {
    if (boundary === undefined) {
      if (overlaps(member, period)) return member;
      boundary = member.joinedOn;
      continue;
    }
    // An older version counts only as a finished stay that ended before the newer stay began.
    if (member.leftOn === undefined || member.leftOn >= boundary) continue;
    if (overlaps(member, period)) return member;
    if (member.joinedOn < boundary) boundary = member.joinedOn;
  }
  return undefined;
};

export const providentFactsFor = (
  terms: readonly ProvidentFundRecord[],
  histories: ReadonlyMap<string, readonly ProvidentMemberRecord[]>,
  period: Period,
): ReadonlyMap<string, ProvidentFacts> => {
  const inForce = termsInForce(terms, period.periodEnd);
  const out = new Map<string, ProvidentFacts>();
  if (inForce === undefined) return out;
  for (const [employmentId, history] of histories) {
    const member = membershipFor(history, period);
    if (member === undefined) continue;
    out.set(employmentId, {
      fundVersion: inForce.fundVersion,
      employeeBasisPoints: inForce.employeeBasisPoints,
      employerBasisPoints: inForce.employerBasisPoints,
      base: inForce.base,
      memberVersion: member.memberVersion,
      joinedOn: member.joinedOn,
      ...(member.leftOn === undefined ? {} : { leftOn: member.leftOn }),
    });
  }
  return out;
};
