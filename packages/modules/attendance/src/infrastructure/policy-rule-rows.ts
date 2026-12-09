import type { PolicyState } from '../domain/attendance-policy.js';
import type { RoundingMode } from '../domain/attendance-vocabulary.js';

import { asVersion, orNull, type RowValues } from './row-writer.js';

/**
 * The attendance policy columns added after the 9 Dec 2026 attendance audit (migration
 * 20261209220000), apart from `record-rows.ts` for size.
 */
export interface PolicyAuditRuleRow {
  readonly deduct_unpunched_breaks: boolean;
  readonly max_interval_minutes: number | string;
  readonly overtime_rounding_minutes: number | string;
  readonly overtime_rounding_mode: string;
  readonly daily_limit_minutes: number | string | null;
  readonly weekly_limit_minutes: number | string | null;
  readonly week_starts_on: number | string;
  readonly night_start_local: string | null;
  readonly night_end_local: string | null;
  readonly offline_backlog_hours: number | string;
}

/** The rules added after the 9 Dec 2026 attendance audit. */
export const auditRulesOf = (
  row: PolicyAuditRuleRow,
): Pick<
  PolicyState,
  | 'deductUnpunchedBreaks'
  | 'maxIntervalMinutes'
  | 'overtimeRoundingMinutes'
  | 'overtimeRoundingMode'
  | 'dailyLimitMinutes'
  | 'weeklyLimitMinutes'
  | 'weekStartsOn'
  | 'nightStartLocal'
  | 'nightEndLocal'
  | 'offlineBacklogHours'
> => ({
  deductUnpunchedBreaks: row.deduct_unpunched_breaks,
  maxIntervalMinutes: asVersion(row.max_interval_minutes),
  overtimeRoundingMinutes: asVersion(row.overtime_rounding_minutes),
  overtimeRoundingMode: row.overtime_rounding_mode as RoundingMode,
  ...(row.daily_limit_minutes === null
    ? {}
    : { dailyLimitMinutes: asVersion(row.daily_limit_minutes) }),
  ...(row.weekly_limit_minutes === null
    ? {}
    : { weeklyLimitMinutes: asVersion(row.weekly_limit_minutes) }),
  weekStartsOn: asVersion(row.week_starts_on),
  ...(row.night_start_local === null ? {} : { nightStartLocal: row.night_start_local }),
  ...(row.night_end_local === null ? {} : { nightEndLocal: row.night_end_local }),
  offlineBacklogHours: asVersion(row.offline_backlog_hours),
});

export const auditRuleValues = (state: PolicyState): RowValues => ({
  deduct_unpunched_breaks: state.deductUnpunchedBreaks,
  max_interval_minutes: state.maxIntervalMinutes,
  overtime_rounding_minutes: state.overtimeRoundingMinutes,
  overtime_rounding_mode: state.overtimeRoundingMode,
  daily_limit_minutes: orNull(state.dailyLimitMinutes),
  weekly_limit_minutes: orNull(state.weeklyLimitMinutes),
  week_starts_on: state.weekStartsOn,
  night_start_local: orNull(state.nightStartLocal),
  night_end_local: orNull(state.nightEndLocal),
  offline_backlog_hours: state.offlineBacklogHours,
});
