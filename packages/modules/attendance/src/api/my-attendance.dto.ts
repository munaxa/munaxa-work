import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDate, IsIn, IsOptional, Matches, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

import { CLIENT_KEY_PATTERN } from '../application/self-service.use-case.js';
import { OWN_EVENT_KINDS, OWN_PUNCH_PURPOSES } from '../application/self-service-views.js';

import { PunchLocationBody } from './attendance.dto.js';

/**
 * The wire shape of an employee's own punch. No employment, no source and no device: the server
 * decides all three (who from the session, `mobile`, none). A location is optional evidence the
 * person allowed the app to send, validated exactly as any other source's.
 */
export class OwnPunchBody {
  @ApiProperty({ enum: OWN_EVENT_KINDS })
  @IsIn(OWN_EVENT_KINDS)
  public readonly kind!: (typeof OWN_EVENT_KINDS)[number];

  @ApiPropertyOptional({
    enum: OWN_PUNCH_PURPOSES,
    description:
      'What a clock-in or clock-out was for: ordinary work (the default), hourly leave or overtime.',
  })
  @IsOptional()
  @IsIn(OWN_PUNCH_PURPOSES)
  public readonly purpose?: (typeof OWN_PUNCH_PURPOSES)[number];

  @ApiProperty({
    description: 'The app’s own key for this tap (a UUID), so a retry never records it twice.',
  })
  @Matches(CLIENT_KEY_PATTERN)
  public readonly clientKey!: string;

  @ApiPropertyOptional({
    description:
      'When the person tapped, by the phone’s clock. Used only within the tenant’s skew tolerance.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  public readonly reportedAt?: Date;

  @ApiPropertyOptional({ description: 'Tapped with no connection and sent later.' })
  @IsOptional()
  @IsBoolean()
  public readonly capturedOffline?: boolean;

  /** Where the phone was, if the person allowed it. Evidence only: never a verdict. */
  @ApiPropertyOptional({ type: PunchLocationBody })
  @IsOptional()
  @ValidateNested()
  @Type(() => PunchLocationBody)
  public readonly location?: PunchLocationBody;
}
