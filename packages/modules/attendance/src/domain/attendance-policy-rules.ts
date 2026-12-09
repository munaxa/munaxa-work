import { checkedMinutes, checkedWallClock } from './attendance-aggregate.js';
import type { DefinePolicy, PolicyState } from './attendance-policy-types.js';
import { accept, refuse, type AttendanceResult } from './attendance-rejection.js';
import { MINUTES_PER_DAY, ROUNDING_MODES } from './attendance-vocabulary.js';

/**
 * The policy rules added after the 9 Dec 2026 attendance audit, checked apart from the original
 * figures so each file stays inside its budget.
 */

export const MAX_ROUNDING_MINUTES = 60;

type Defaults = Pick<
  PolicyState,
  | 'deductUnpunchedBreaks'
  | 'maxIntervalMinutes'
  | 'overtimeRoundingMode'
  | 'weekStartsOn'
  | 'offlineBacklogHours'
>;

const MAX_BACKLOG_HOURS = 24 * 31;

type PolicyRules = Pick<
  PolicyState,
  | 'deductUnpunchedBreaks'
  | 'maxIntervalMinutes'
  | 'overtimeRoundingMinutes'
  | 'overtimeRoundingMode'
  | 'weekStartsOn'
  | 'offlineBacklogHours'
> &
  Partial<
    Pick<
      PolicyState,
      'dailyLimitMinutes' | 'weeklyLimitMinutes' | 'nightStartLocal' | 'nightEndLocal'
    >
  >;

/** The rules added after the 9 Dec 2026 attendance audit, each bounded like the figures above. */
export const checkedRules = (
  request: DefinePolicy,
  defaults: Defaults,
): AttendanceResult<PolicyRules> => {
  const mode = request.overtimeRoundingMode ?? defaults.overtimeRoundingMode;

  if (!ROUNDING_MODES.includes(mode)) return refuse('rounding_mode_unknown');

  const values = checkedBounded(request, defaults);

  if (!values.ok) return values;

  const night = checkedNight(request);

  if (!night.ok) return night;

  return accept({
    deductUnpunchedBreaks: request.deductUnpunchedBreaks ?? defaults.deductUnpunchedBreaks,
    overtimeRoundingMode: mode,
    ...(values.value as unknown as Omit<
      PolicyRules,
      'deductUnpunchedBreaks' | 'overtimeRoundingMode'
    >),
    ...night.value,
  });
};

/** The audit rules' numbers, each inside its bounds. Absent limits stay absent. */
const checkedBounded = (
  request: DefinePolicy,
  defaults: Defaults,
): AttendanceResult<Record<string, number>> => {
  const bounded: readonly [string, number | undefined, number, number][] = [
    [
      'maxIntervalMinutes',
      request.maxIntervalMinutes ?? defaults.maxIntervalMinutes,
      60,
      MINUTES_PER_DAY,
    ],
    ['overtimeRoundingMinutes', request.overtimeRoundingMinutes ?? 0, 0, MAX_ROUNDING_MINUTES],
    ['weekStartsOn', request.weekStartsOn ?? defaults.weekStartsOn, 0, 6],
    [
      'offlineBacklogHours',
      request.offlineBacklogHours ?? defaults.offlineBacklogHours,
      0,
      MAX_BACKLOG_HOURS,
    ],
    ['dailyLimitMinutes', request.dailyLimitMinutes, 1, MINUTES_PER_DAY],
    ['weeklyLimitMinutes', request.weeklyLimitMinutes, 1, MINUTES_PER_DAY * 7],
  ];
  const values: Record<string, number> = {};

  for (const [field, value, min, max] of bounded) {
    if (value === undefined) continue;
    const checked = checkedMinutes(value, field, { min, max });

    if (!checked.ok) return checked;
    values[field] = checked.value;
  }
  return accept(values);
};

/** A night window has both ends or neither. */
const checkedNight = (
  request: DefinePolicy,
): AttendanceResult<Partial<Pick<PolicyState, 'nightStartLocal' | 'nightEndLocal'>>> => {
  if ((request.nightStartLocal === undefined) !== (request.nightEndLocal === undefined)) {
    return refuse('night_window_incomplete');
  }
  if (request.nightStartLocal === undefined || request.nightEndLocal === undefined) {
    return accept({});
  }
  const start = checkedWallClock(request.nightStartLocal, 'nightStartLocal');

  if (!start.ok) return start;

  const end = checkedWallClock(request.nightEndLocal, 'nightEndLocal');

  if (!end.ok) return end;
  return accept({ nightStartLocal: start.value, nightEndLocal: end.value });
};
