import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/** Yearly leave days (owner asks, 7 Dec 2026). The domain checks the same limits again. */

export class ServiceBandBody {
  @ApiProperty({ description: 'From this many full years of service. The first band is 0.' })
  @IsInt()
  @Min(0)
  @Max(60)
  public readonly fromYears!: number;

  @ApiProperty({ description: 'Minutes of leave a year from then (working-day minutes).' })
  @IsInt()
  @Min(0)
  @Max(527040)
  public readonly minutes!: number;
}

export class YearlyDaysBody {
  @ApiProperty()
  @IsInt()
  @Min(0)
  public readonly expectedVersion!: number;

  @ApiProperty({ type: [ServiceBandBody] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ServiceBandBody)
  public readonly bands!: readonly ServiceBandBody[];

  @ApiProperty({
    description: 'What happens to unused days at the year close.',
    enum: ['none', 'unlimited', 'capped_minutes'],
  })
  @IsIn(['none', 'unlimited', 'capped_minutes'])
  public readonly carryOverMethod!: 'none' | 'unlimited' | 'capped_minutes';

  @ApiPropertyOptional({ description: 'With capped_minutes: the most that moves, in minutes.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(527040)
  public readonly carryOverCapMinutes?: number;

  @ApiPropertyOptional({ description: 'Months into the new year carried days can be used.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24)
  public readonly carryOverExpiryMonths?: number;
}

export class PersonalDaysBody {
  @ApiProperty()
  @IsUUID()
  public readonly employmentId!: string;

  @ApiProperty()
  @IsUUID()
  public readonly leaveTypeId!: string;

  @ApiProperty({ description: "This person's own leave a year, in working-day minutes." })
  @IsInt()
  @Min(0)
  @Max(527040)
  public readonly minutesPerYear!: number;

  @ApiProperty({ description: 'Required: why this person has their own yearly days.' })
  @IsString()
  @Length(1, 512)
  public readonly note!: string;
}

export class ClearPersonalDaysBody {
  @ApiProperty()
  @IsUUID()
  public readonly employmentId!: string;

  @ApiProperty()
  @IsUUID()
  public readonly leaveTypeId!: string;
}
