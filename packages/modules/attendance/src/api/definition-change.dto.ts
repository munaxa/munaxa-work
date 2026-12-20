import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { SHIFT_KINDS } from '../domain/attendance-vocabulary.js';

import { BilingualName, CIVIL_DATE_PATTERN, WALL_CLOCK_PATTERN } from './attendance.dto.js';
import { MAX_GRACE_MINUTES } from './definition.dto.js';

/** The wire shapes for changing a shift or a rota from a date (owner test 20 Dec 2026). */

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
