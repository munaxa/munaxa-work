import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { ROUNDING_MODES, SEGMENT_KINDS, SHIFT_KINDS } from '../domain/attendance-vocabulary.js';

import {
  BilingualName,
  CIVIL_DATE_PATTERN,
  CODE_PATTERN,
  WALL_CLOCK_PATTERN,
} from './attendance.dto.js';

/**
 * The wire shapes for defining what people are measured against.
 *
 * **A schedule's zone is required and there is no default.** Wall-clock times mean nothing without
 * the zone they are meant in, and a defaulted zone would silently file a night shift in Riyadh
 * against UTC — the exact failure this module is built to avoid (ADR-0055).
 *
 * **Nothing statutory ships.** Every tolerance on `DefinePolicyBody` is optional and every
 * unconfigured value is the inert one. A shipped grace period would be this product deciding a
 * labour-relations question for a customer who never asked, and in several markets the answer is
 * statutory and belongs to a country pack (00B).
 *
 * The import body lives in `import.dto.ts`.
 */

const MAX_GRACE_MINUTES = 240;
const MAX_FLEX_MINUTES = 720;
const MAX_MINUTES_IN_DAY = 1440;

export class DefineShiftBody {
  @ApiProperty({ example: 'day-shift' })
  @Matches(CODE_PATTERN)
  public readonly code!: string;

  @ApiProperty({ type: BilingualName })
  @ValidateNested()
  @Type(() => BilingualName)
  public readonly name!: BilingualName;

  @ApiProperty({ enum: SHIFT_KINDS })
  @IsIn(SHIFT_KINDS)
  public readonly kind!: (typeof SHIFT_KINDS)[number];

  @ApiProperty({ example: '08:00', description: 'Wall clock. The schedule says in which zone.' })
  @Matches(WALL_CLOCK_PATTERN)
  public readonly startLocal!: string;

  @ApiProperty({
    example: '17:00',
    description: 'Earlier than the start means it crosses midnight.',
  })
  @Matches(WALL_CLOCK_PATTERN)
  public readonly endLocal!: string;

  @ApiPropertyOptional({ description: 'Required on a flexible shift, forbidden on any other.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_FLEX_MINUTES)
  public readonly flexWindowMinutes?: number;

  @ApiPropertyOptional({ example: '10:00' })
  @IsOptional()
  @Matches(WALL_CLOCK_PATTERN)
  public readonly coreStartLocal?: string;

  @ApiPropertyOptional({ example: '15:00' })
  @IsOptional()
  @Matches(WALL_CLOCK_PATTERN)
  public readonly coreEndLocal?: string;

  @ApiPropertyOptional({ description: 'Zero unless the tenant configures one. Nothing ships.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_GRACE_MINUTES)
  public readonly graceInMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_GRACE_MINUTES)
  public readonly graceOutMinutes?: number;

  @ApiPropertyOptional({
    description: 'Defaults to the span, less whatever unpaid break it holds.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_MINUTES_IN_DAY)
  public readonly expectedMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  public readonly metadata?: Record<string, string>;
}

export class AddSegmentBody {
  @ApiProperty()
  @IsInt()
  @Min(1)
  public readonly sequence!: number;

  @ApiProperty({ enum: SEGMENT_KINDS })
  @IsIn(SEGMENT_KINDS)
  public readonly kind!: (typeof SEGMENT_KINDS)[number];

  @ApiProperty({ example: '12:00' })
  @Matches(WALL_CLOCK_PATTERN)
  public readonly startLocal!: string;

  @ApiProperty({ example: '13:00' })
  @Matches(WALL_CLOCK_PATTERN)
  public readonly endLocal!: string;

  @ApiPropertyOptional({
    description: 'Whether a break is paid is a property of the shift, never of the punches.',
  })
  @IsOptional()
  @IsBoolean()
  public readonly paid?: boolean;
}

export class DefineScheduleBody {
  @ApiProperty({ example: 'weekly-office' })
  @Matches(CODE_PATTERN)
  public readonly code!: string;

  @ApiProperty({ type: BilingualName })
  @ValidateNested()
  @Type(() => BilingualName)
  public readonly name!: BilingualName;

  @ApiProperty({
    example: 'Asia/Riyadh',
    description: 'An IANA zone. Required — and the reason this module needs no location model.',
  })
  @IsString()
  @Length(1, 64)
  public readonly zone!: string;

  @ApiProperty({ description: 'Seven for a week, twenty-eight for a four-week rotation.' })
  @IsInt()
  @Min(1)
  @Max(366)
  public readonly cycleLengthDays!: number;

  @ApiProperty({ example: '2026-05-04', description: 'The date cycle position zero begins on.' })
  @Matches(CIVIL_DATE_PATTERN)
  public readonly cycleAnchorDate!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  public readonly metadata?: Record<string, string>;
}

export class PlaceShiftBody {
  @ApiProperty({
    description: 'A position left empty is a rest day, and the absence is the answer.',
  })
  @IsInt()
  @Min(0)
  @Max(365)
  public readonly cyclePosition!: number;

  @ApiProperty()
  @IsUUID()
  public readonly shiftId!: string;
}

export class AssignScheduleBody {
  @ApiProperty()
  @IsUUID()
  public readonly employmentId!: string;

  @ApiProperty({ example: '2026-01-01' })
  @Matches(CIVIL_DATE_PATTERN)
  public readonly effectiveFrom!: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(CIVIL_DATE_PATTERN)
  public readonly effectiveTo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(CODE_PATTERN)
  public readonly reasonCode?: string;
}

export class EndAssignmentBody {
  @ApiProperty({ example: '2026-05-31', description: 'The last date the assignment covers.' })
  @Matches(CIVIL_DATE_PATTERN)
  public readonly effectiveTo!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  public readonly expectedVersion!: number;
}

export class DefinePolicyBody {
  @ApiProperty({ example: 'standard' })
  @Matches(CODE_PATTERN)
  public readonly code!: string;

  @ApiProperty({ type: BilingualName })
  @ValidateNested()
  @Type(() => BilingualName)
  public readonly name!: BilingualName;

  @ApiProperty({ example: '2026-01-01' })
  @Matches(CIVIL_DATE_PATTERN)
  public readonly effectiveFrom!: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(CIVIL_DATE_PATTERN)
  public readonly effectiveTo?: string;

  @ApiPropertyOptional({ description: 'Zero means no rounding, which is what ships.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  public readonly roundingMinutes?: number;

  @ApiPropertyOptional({ enum: ROUNDING_MODES })
  @IsOptional()
  @IsIn(ROUNDING_MODES)
  public readonly roundingMode?: (typeof ROUNDING_MODES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_GRACE_MINUTES)
  public readonly lateToleranceMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_GRACE_MINUTES)
  public readonly earlyDepartureToleranceMinutes?: number;

  @ApiPropertyOptional({ description: 'Two punches of one kind inside this window are flagged.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  public readonly duplicateWindowSeconds?: number;

  @ApiPropertyOptional({ description: 'Beyond this drift a client clock is disbelieved.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  public readonly clockSkewToleranceSeconds?: number;

  @ApiPropertyOptional({
    description: 'Worked time beyond the expected day plus this is candidate.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_MINUTES_IN_DAY)
  public readonly overtimeThresholdMinutes?: number;

  @ApiPropertyOptional({
    description: 'Whether unapproved overtime blocks sign-off. A jurisdiction question, not ours.',
  })
  @IsOptional()
  @IsBoolean()
  public readonly overtimeRequiresApproval?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public readonly absenceBlocksApproval?: boolean;

  @ApiPropertyOptional({
    description: 'Deduct a scheduled unpaid break nobody punched. Defaults to true.',
  })
  @IsOptional()
  @IsBoolean()
  public readonly deductUnpunchedBreaks?: boolean;

  @ApiPropertyOptional({ description: 'A worked interval longer than this is not counted.' })
  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(MAX_MINUTES_IN_DAY)
  public readonly maxIntervalMinutes?: number;

  @ApiPropertyOptional({ description: 'Overtime rounded on its own. Zero: no rounding.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  public readonly overtimeRoundingMinutes?: number;

  @ApiPropertyOptional({ enum: ROUNDING_MODES })
  @IsOptional()
  @IsIn(ROUNDING_MODES)
  public readonly overtimeRoundingMode?: (typeof ROUNDING_MODES)[number];

  @ApiPropertyOptional({ description: 'Daily working-time limit, warned past (Jordan: 480).' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_MINUTES_IN_DAY)
  public readonly dailyLimitMinutes?: number;

  @ApiPropertyOptional({ description: 'Weekly working-time limit, warned past (Jordan: 2880).' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_MINUTES_IN_DAY * 7)
  public readonly weeklyLimitMinutes?: number;

  @ApiPropertyOptional({ description: '0 = Sunday … 6 = Saturday. Defaults to 6.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(6)
  public readonly weekStartsOn?: number;

  @ApiPropertyOptional({ example: '22:00' })
  @IsOptional()
  @Matches(WALL_CLOCK_PATTERN)
  public readonly nightStartLocal?: string;

  @ApiPropertyOptional({ example: '06:00' })
  @IsOptional()
  @Matches(WALL_CLOCK_PATTERN)
  public readonly nightEndLocal?: string;

  @ApiPropertyOptional({
    description: 'How far back an offline or imported punch keeps its own time. Defaults to 168.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(744)
  public readonly offlineBacklogHours?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  public readonly metadata?: Record<string, string>;
}

/** "Change" on a shift (owner test 20 Dec 2026): the next version, in force from a date. */
export class ChangeShiftBody {
  @ApiProperty()
  @IsInt()
  @Min(0)
  public readonly expectedVersion!: number;

  @ApiProperty({ example: '2026-12-21', description: 'Days before this keep the old times.' })
  @Matches(CIVIL_DATE_PATTERN)
  public readonly effectiveFrom!: string;

  @ApiProperty({ type: BilingualName })
  @ValidateNested()
  @Type(() => BilingualName)
  public readonly name!: BilingualName;

  @ApiProperty({ enum: SHIFT_KINDS })
  @IsIn(SHIFT_KINDS)
  public readonly kind!: (typeof SHIFT_KINDS)[number];

  @ApiProperty({ example: '08:00' })
  @Matches(WALL_CLOCK_PATTERN)
  public readonly startLocal!: string;

  @ApiProperty({ example: '17:00' })
  @Matches(WALL_CLOCK_PATTERN)
  public readonly endLocal!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_GRACE_MINUTES)
  public readonly graceInMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_GRACE_MINUTES)
  public readonly graceOutMinutes?: number;

  @ApiPropertyOptional({ example: '13:00', description: 'An unpaid break, with its end.' })
  @IsOptional()
  @Matches(WALL_CLOCK_PATTERN)
  public readonly breakStartLocal?: string;

  @ApiPropertyOptional({ example: '13:30' })
  @IsOptional()
  @Matches(WALL_CLOCK_PATTERN)
  public readonly breakEndLocal?: string;
}

export class RotaPlacementBody {
  @ApiProperty()
  @IsInt()
  @Min(0)
  @Max(365)
  public readonly cyclePosition!: number;

  @ApiProperty()
  @IsUUID()
  public readonly shiftId!: string;
}

/** "Change" on a rota (owner test 20 Dec 2026): its name and each day's shift, from a date. */
export class ChangeScheduleBody {
  @ApiProperty()
  @IsInt()
  @Min(0)
  public readonly expectedVersion!: number;

  @ApiProperty({ example: '2026-12-21' })
  @Matches(CIVIL_DATE_PATTERN)
  public readonly effectiveFrom!: string;

  @ApiProperty({ type: BilingualName })
  @ValidateNested()
  @Type(() => BilingualName)
  public readonly name!: BilingualName;

  @ApiProperty({ type: [RotaPlacementBody] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(366)
  @ValidateNested({ each: true })
  @Type(() => RotaPlacementBody)
  public readonly placements!: RotaPlacementBody[];
}
