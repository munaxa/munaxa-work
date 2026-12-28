import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';

/** A grade's name. Arabic may be left out: it is then the English name. */
export class GradeNameBody {
  @ApiProperty({ example: 'A' })
  @IsString()
  @Length(1, 64)
  public readonly en!: string;

  @ApiPropertyOptional({ example: 'A' })
  @IsOptional()
  @IsString()
  @Length(0, 64)
  public readonly ar?: string;
}

export class DefineGradeBody {
  @ApiProperty({ type: GradeNameBody })
  @ValidateNested()
  @Type(() => GradeNameBody)
  public readonly name!: GradeNameBody;
}

export class ChangeGradeBody {
  @ApiPropertyOptional({ type: GradeNameBody })
  @IsOptional()
  @ValidateNested()
  @Type(() => GradeNameBody)
  public readonly name?: GradeNameBody;

  @ApiPropertyOptional({ description: 'false retires the grade, true brings it back.' })
  @IsOptional()
  @IsBoolean()
  public readonly active?: boolean;

  @ApiProperty({ description: 'The version the caller read. Required.' })
  @IsInt()
  @Min(1)
  public readonly expectedVersion!: number;
}
