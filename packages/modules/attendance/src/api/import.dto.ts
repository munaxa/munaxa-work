import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsDate,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { EVENT_KINDS } from '../domain/attendance-vocabulary.js';

/**
 * The import body carries normalized rows, never a vendor payload. A biometric reader, a turnstile
 * and a QR gate all arrive here as the same shape, produced by an adapter outside this module
 * (ADR-0057).
 */

const MAX_IMPORT_ROWS = 2000;

/** One normalized punch from an adapter. No vendor field reaches this module (ADR-0057). */
export class ImportRowBody {
  @ApiProperty()
  @IsUUID()
  public readonly employmentId!: string;

  @ApiProperty({ enum: EVENT_KINDS })
  @IsIn(EVENT_KINDS)
  public readonly kind!: (typeof EVENT_KINDS)[number];

  @ApiProperty({ description: 'When it happened, as the originating system recorded it.' })
  @Type(() => Date)
  @IsDate()
  public readonly reportedAt!: Date;

  @ApiPropertyOptional({
    description: "The row's own identifier. What makes a re-run skip rather than duplicate.",
  })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  public readonly sourceReference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 128)
  public readonly deviceReference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 1024)
  public readonly note?: string;
}

export class ImportEventsBody {
  @ApiPropertyOptional({ description: 'What produced this batch, for the operator who reads it.' })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  public readonly sourceLabel?: string;

  @ApiProperty({ type: [ImportRowBody], description: 'Bounded, so one request cannot be a job.' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImportRowBody)
  public readonly rows!: ImportRowBody[];
}

export const IMPORT_ROW_LIMIT = MAX_IMPORT_ROWS;
