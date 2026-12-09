import type { BilingualInput, BilingualText, Metadata } from './attendance-aggregate.js';
import type { DefinitionStatus, PolicySource, RoundingMode } from './attendance-vocabulary.js';

/** The policy's shapes, apart from its rules so the rule checks can read them. */

export interface PolicyState {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: BilingualText;
  readonly source: PolicySource;
  readonly roundingMinutes: number;
  readonly roundingMode: RoundingMode;
  readonly lateToleranceMinutes: number;
  readonly earlyDepartureToleranceMinutes: number;
  readonly duplicateWindowSeconds: number;
  readonly clockSkewToleranceSeconds: number;
  readonly overtimeThresholdMinutes: number;
  readonly overtimeRequiresApproval: boolean;
  readonly absenceBlocksApproval: boolean;
  /**
   * A scheduled unpaid break nobody punched is still deducted (audit F2, 9 Dec 2026). The law does
   * not count meal and rest time as working hours (Jordan Art. 56), so a person who skips the break
   * punch is not credited with it. A tenant that pays through unpunched breaks turns this off.
   */
  readonly deductUnpunchedBreaks: boolean;
  /** One worked interval longer than this is not counted and blocks the day (impossible duration). */
  readonly maxIntervalMinutes: number;
  /** Overtime rounded on its own, after the day's rounding, where a tenant wants that. */
  readonly overtimeRoundingMinutes: number;
  readonly overtimeRoundingMode: RoundingMode;
  /** Working-time limits; absent means none is checked. A country pack supplies the law's values. */
  readonly dailyLimitMinutes?: number;
  readonly weeklyLimitMinutes?: number;
  /** 0 = Sunday … 6 = Saturday: the day a working week begins for the weekly limit. */
  readonly weekStartsOn: number;
  /** The night window whose worked minutes are counted separately, where a tenant sets one. */
  readonly nightStartLocal?: string;
  readonly nightEndLocal?: string;
  /** How far back a punch captured offline or imported is still taken at its own time (audit C-1). */
  readonly offlineBacklogHours: number;
  readonly status: DefinitionStatus;
  readonly effectiveFrom: string;
  readonly effectiveTo?: string;
  readonly versionNumber: number;
  readonly publishedAt?: Date;
  readonly publishedBy?: string;
  readonly metadata: Metadata;
  readonly version: number;
}

export interface DefinePolicy {
  readonly tenantId: string;
  readonly code: string;
  readonly name: BilingualInput;
  readonly effectiveFrom: string;
  readonly effectiveTo?: string;
  readonly roundingMinutes?: number;
  readonly roundingMode?: RoundingMode;
  readonly lateToleranceMinutes?: number;
  readonly earlyDepartureToleranceMinutes?: number;
  readonly duplicateWindowSeconds?: number;
  readonly clockSkewToleranceSeconds?: number;
  readonly overtimeThresholdMinutes?: number;
  readonly overtimeRequiresApproval?: boolean;
  readonly absenceBlocksApproval?: boolean;
  readonly deductUnpunchedBreaks?: boolean;
  readonly maxIntervalMinutes?: number;
  readonly overtimeRoundingMinutes?: number;
  readonly overtimeRoundingMode?: RoundingMode;
  readonly dailyLimitMinutes?: number;
  readonly weeklyLimitMinutes?: number;
  readonly weekStartsOn?: number;
  readonly nightStartLocal?: string;
  readonly nightEndLocal?: string;
  readonly offlineBacklogHours?: number;
  readonly versionNumber?: number;
  readonly metadata?: Metadata;
}
