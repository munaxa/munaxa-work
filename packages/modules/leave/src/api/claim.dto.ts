import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { CLAIM_KINDS } from '../domain/leave-claim.js';

import {
  CIVIL_DATE_PATTERN,
  CODE_PATTERN,
  VersionedBody,
  WALL_CLOCK_PATTERN,
} from './definition.dto.js';

/**
 * The wire shapes for overtime claims and reimbursement requests (ADR-0087). No body names the
 * employee, the requester or the decider: all three come from the signed-in person.
 */

const AMOUNT_PATTERN = /^\d{1,9}(\.\d{1,3})?$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const STEPS = ['line_manager', 'hr'];

export class ClaimTypeNameBody {
  @ApiProperty()
  @IsString()
  @Length(1, 120)
  public readonly en!: string;

  @ApiPropertyOptional({ description: 'Defaults to the English name.' })
  @IsOptional()
  @IsString()
  @Length(0, 120)
  public readonly ar?: string;
}

export class DefineClaimTypeBody {
  @ApiProperty({ enum: CLAIM_KINDS })
  @IsIn([...CLAIM_KINDS])
  public readonly kind!: string;

  @ApiProperty({ description: 'Lowercase letters, digits and hyphens.' })
  @Matches(CODE_PATTERN)
  public readonly code!: string;

  @ApiProperty({ type: ClaimTypeNameBody })
  @ValidateNested()
  @Type(() => ClaimTypeNameBody)
  public readonly name!: ClaimTypeNameBody;

  @ApiPropertyOptional({
    enum: STEPS,
    isArray: true,
    description: 'In order. Default: manager, HR.',
  })
  @IsOptional()
  @IsArray()
  @IsIn(STEPS, { each: true })
  public readonly approvalSteps?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public readonly attachmentRequired?: boolean;

  @ApiPropertyOptional({ description: 'Expense types only. Default JOD.' })
  @IsOptional()
  @Matches(CURRENCY_PATTERN)
  public readonly currency?: string;
}

export class ChangeClaimTypeBody extends VersionedBody {
  @ApiPropertyOptional({ type: ClaimTypeNameBody })
  @IsOptional()
  @ValidateNested()
  @Type(() => ClaimTypeNameBody)
  public readonly name?: ClaimTypeNameBody;

  @ApiPropertyOptional({ enum: STEPS, isArray: true })
  @IsOptional()
  @IsArray()
  @IsIn(STEPS, { each: true })
  public readonly approvalSteps?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public readonly attachmentRequired?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public readonly active?: boolean;
}

export class OwnClaimBody {
  @ApiProperty()
  @IsUUID()
  public readonly claimTypeId!: string;

  @ApiProperty({ description: 'The day worked, or the day of the expense.' })
  @Matches(CIVIL_DATE_PATTERN)
  public readonly workDate!: string;

  @ApiPropertyOptional({ description: 'Overtime: from, HH:MM.' })
  @IsOptional()
  @Matches(WALL_CLOCK_PATTERN)
  public readonly startTime?: string;

  @ApiPropertyOptional({ description: 'Overtime: to, HH:MM, later the same day.' })
  @IsOptional()
  @Matches(WALL_CLOCK_PATTERN)
  public readonly endTime?: string;

  @ApiPropertyOptional({ description: 'Expense: the amount, in the type’s currency.' })
  @IsOptional()
  @Matches(AMOUNT_PATTERN)
  public readonly amount?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, 120)
  public readonly project?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, 1024)
  public readonly note?: string;

  @ApiPropertyOptional({ description: 'An upload from POST me/leave/documents.' })
  @IsOptional()
  @IsUUID()
  public readonly attachmentId?: string;

  @ApiPropertyOptional({
    description: 'Several uploads (owner, 8 Dec 2026): at most five, with attachmentId.',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsUUID('all', { each: true })
  public readonly attachmentIds?: string[];
}

export class WithdrawClaimBody extends VersionedBody {}
