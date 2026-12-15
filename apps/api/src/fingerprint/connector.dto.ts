import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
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

import { PUNCH_DIRECTIONS, type PunchDirection } from './punch-rules.js';

/**
 * The connector's wire format, version 1 (owner approved the design, 15 Dec 2026). Normalised by
 * the connector on the customer's computer: a vendor's columns never reach Work.
 */

/** At most this many readings in one request; the connector sends more in several. */
export const MAX_PUNCHES = 500;
/** At most this many device users in one call; the connector sends 300 at a time (L-6). */
export const MAX_NUMBERS = 500;

/** As the device's table holds it, letters included (owner, 15 Dec 2026): A-222, 222, xxx22. */
export const DEVICE_NUMBER = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,31}$/;

export class ConnectorPunchBody {
  @ApiProperty({ description: "The connector's own reference, echoed in the answer." })
  @IsString()
  @Length(1, 128)
  public readonly ref!: string;

  @ApiProperty({ description: 'The user number on the device, as its table holds it.' })
  @Matches(DEVICE_NUMBER)
  public readonly number!: string;

  @ApiProperty({ description: 'When the finger was read, with its offset.' })
  @Type(() => Date)
  @IsDate()
  public readonly at!: Date;

  @ApiProperty({ enum: PUNCH_DIRECTIONS })
  @IsIn(PUNCH_DIRECTIONS)
  public readonly direction!: PunchDirection;

  @ApiPropertyOptional({ description: 'The reader it came from, as the customer named it.' })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  public readonly device?: string;

  @ApiPropertyOptional({
    description: 'The name on the device, for HR when the number matches nobody.',
  })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  public readonly nameOnDevice?: string;
}

export class ConnectorPunchesBody {
  @ApiProperty({ type: [ConnectorPunchBody] })
  @IsArray()
  @ArrayMaxSize(MAX_PUNCHES)
  @ValidateNested({ each: true })
  @Type(() => ConnectorPunchBody)
  public readonly punches!: ConnectorPunchBody[];
}

export class ConnectorNumberBody {
  @ApiProperty()
  @Matches(DEVICE_NUMBER)
  public readonly number!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 120)
  public readonly nameOnDevice?: string;
}

export class ConnectorNumbersBody {
  @ApiProperty({ type: [ConnectorNumberBody] })
  @IsArray()
  @ArrayMaxSize(MAX_NUMBERS)
  @ValidateNested({ each: true })
  @Type(() => ConnectorNumberBody)
  public readonly numbers!: ConnectorNumberBody[];
}

export class ConnectorSummaryBody {
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  public readonly sentToday?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  public readonly waiting?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  public readonly unmatched?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  public readonly errors?: number;
}

export class ConnectorHelloBody {
  @ApiProperty({ description: "The connector's version." })
  @Matches(/^[0-9A-Za-z.+-]{1,32}$/)
  public readonly version!: string;

  @ApiPropertyOptional({ type: ConnectorSummaryBody })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ConnectorSummaryBody)
  public readonly summary?: ConnectorSummaryBody;
}

// --- The admin page ---------------------------------------------------------------------------

export class NewConnectorKeyBody {
  @ApiProperty({ description: 'The site the key is for, as people call it.' })
  @IsString()
  @Length(1, 120)
  public readonly name!: string;

  @ApiPropertyOptional({ description: 'The work site, when it is one of the clock-in sites.' })
  @IsOptional()
  @IsUUID()
  public readonly workSiteId?: string;
}

export class DeviceSettingBody {
  @ApiProperty({ description: "Whether the company's devices use their own numbers." })
  @IsBoolean()
  public readonly ownNumbers!: boolean;
}

export class DeviceNumberBody {
  @ApiProperty({ description: "The person's number on the device, as the device holds it." })
  @Matches(DEVICE_NUMBER)
  public readonly deviceNumber!: string;
}
