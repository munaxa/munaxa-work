import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * A pay group's account codes, changed after it was defined (8 Dec 2026). Each field is optional;
 * an empty string clears an optional account so the group falls back again.
 */
export class AmendGroupAccountsBody {
  @ApiProperty()
  @IsInt()
  @Min(1)
  public readonly expectedVersion!: number;

  @ApiPropertyOptional({ example: '6110' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  public readonly expenseAccount?: string;

  @ApiPropertyOptional({ example: '2390' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  public readonly deductionAccount?: string;

  @ApiPropertyOptional({ example: '2300' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  public readonly payableAccount?: string;

  @ApiPropertyOptional({ example: '6120' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  public readonly employerCostAccount?: string;

  @ApiPropertyOptional({ example: '2310' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  public readonly socialSecurityPayableAccount?: string;

  @ApiPropertyOptional({ example: '2320' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  public readonly taxPayableAccount?: string;
}

/** Extra monthly salaries the company pays a year: 1 for a 13th salary (12 Dec 2026). */
export class AmendGroupExtraSalariesBody {
  @ApiProperty()
  @IsInt()
  @Min(1)
  public readonly expectedVersion!: number;

  @ApiProperty({ minimum: 0, maximum: 12, example: 1 })
  @IsInt()
  @Min(0)
  @Max(12)
  public readonly extraSalariesPerYear!: number;
}

/** Which pay an overtime hour is priced from (8 Dec 2026). */
export class AmendGroupOvertimeBody {
  @ApiProperty()
  @IsInt()
  @Min(1)
  public readonly expectedVersion!: number;

  @ApiProperty({ enum: ['fixed_pay', 'basic'] })
  @IsIn(['fixed_pay', 'basic'])
  public readonly overtimeBase!: string;
}
