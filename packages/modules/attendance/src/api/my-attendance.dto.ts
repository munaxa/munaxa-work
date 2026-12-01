import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDate, IsIn, IsOptional, Matches } from 'class-validator';
import { Type } from 'class-transformer';

import { CLIENT_KEY_PATTERN } from '../application/self-service.use-case.js';
import { OWN_EVENT_KINDS } from '../application/self-service-views.js';

/**
 * The wire shape of an employee's own punch. No employment, no source, no device, no location:
 * the server decides all four (who from the session, `mobile`, none, none).
 */
export class OwnPunchBody {
  @ApiProperty({ enum: OWN_EVENT_KINDS })
  @IsIn(OWN_EVENT_KINDS)
  public readonly kind!: (typeof OWN_EVENT_KINDS)[number];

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
}
