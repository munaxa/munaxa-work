import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { LOAN_KINDS, MAX_INSTALMENTS, MAX_NOTE } from '../domain/loan.js';

/** Recording a loan or salary advance. The instalment is worked out: amount ÷ count, rounded up. */
export class RecordLoanBody {
  @ApiProperty({ format: 'uuid', description: 'The employment repaying it. Never a person.' })
  @IsUUID()
  public employmentId!: string;

  @ApiProperty({ enum: LOAN_KINDS })
  @IsIn(LOAN_KINDS)
  public kind!: string;

  @ApiProperty({ example: 'JOD', pattern: '^[A-Z]{3}$' })
  @Matches(/^[A-Z]{3}$/)
  public currencyCode!: string;

  @ApiProperty({ example: '1500.000', description: 'A decimal amount in the currency.' })
  @Matches(/^\d{1,14}(\.\d{1,4})?$/)
  public amount!: string;

  @ApiProperty({ minimum: 1, maximum: MAX_INSTALMENTS })
  @IsInt()
  @Min(1)
  @Max(MAX_INSTALMENTS)
  public instalmentCount!: number;

  @ApiProperty({ example: '2027-01', description: 'The first pay month an instalment is taken.' })
  @Matches(/^\d{4}-\d{2}$/)
  public firstPeriod!: string;

  @ApiPropertyOptional({ maxLength: MAX_NOTE })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NOTE)
  public note?: string;
}

/** Cancelling a loan recorded by mistake: only while payroll has taken nothing for it. */
export class CancelLoanBody {
  @ApiProperty({ maxLength: MAX_NOTE })
  @IsString()
  @MaxLength(MAX_NOTE)
  public reason!: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  public expectedVersion!: number;
}
