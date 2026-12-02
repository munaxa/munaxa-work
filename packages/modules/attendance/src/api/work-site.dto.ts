import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';

import {
  DEFAULT_RADIUS_METRES,
  MAX_RADIUS_METRES,
  MIN_RADIUS_METRES,
  SITE_NAME_LIMIT,
} from '../domain/work-site.js';
import { SITE_RULE_CHOICES, type SiteRuleChoice } from '../application/work-site.use-case.js';

import { VersionedBody } from './attendance.dto.js';

/** A work site as an administrator draws it: a name, a centre and a radius (ADR-0084). */
export class DefineWorkSiteBody {
  @ApiProperty({ description: 'What people call the place, e.g. "Head office".' })
  @IsString()
  @Length(1, SITE_NAME_LIMIT)
  public readonly name!: string;

  @ApiProperty({ description: 'The centre of the area.' })
  @IsLatitude()
  public readonly latitude!: number;

  @ApiProperty({ description: 'The centre of the area.' })
  @IsLongitude()
  public readonly longitude!: number;

  @ApiPropertyOptional({
    description: `How far from the centre a clock-in is accepted, in metres. ${String(DEFAULT_RADIUS_METRES)} when left out.`,
    minimum: MIN_RADIUS_METRES,
    maximum: MAX_RADIUS_METRES,
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_RADIUS_METRES)
  @Max(MAX_RADIUS_METRES)
  public readonly radiusMetres?: number;
}

export class ChangeWorkSiteBody extends VersionedBody {
  @ApiProperty()
  @IsString()
  @Length(1, SITE_NAME_LIMIT)
  public readonly name!: string;

  @ApiProperty()
  @IsLatitude()
  public readonly latitude!: number;

  @ApiProperty()
  @IsLongitude()
  public readonly longitude!: number;

  @ApiProperty({ minimum: MIN_RADIUS_METRES, maximum: MAX_RADIUS_METRES })
  @IsInt()
  @Min(MIN_RADIUS_METRES)
  @Max(MAX_RADIUS_METRES)
  public readonly radiusMetres!: number;

  @ApiProperty({ description: 'Switched off, the site checks nobody until it is switched on.' })
  @IsBoolean()
  public readonly active!: boolean;
}

/** How one employment is checked at clock-in. */
export class SetSiteRuleBody {
  @ApiProperty({
    enum: SITE_RULE_CHOICES,
    description:
      '`any`: any active site. `site`: the named site only. `remote`: not checked (works remotely).',
  })
  @IsIn(SITE_RULE_CHOICES)
  public readonly choice!: SiteRuleChoice;

  @ApiPropertyOptional({ description: 'Required when `choice` is `site`.' })
  @IsOptional()
  @IsUUID()
  public readonly siteId?: string;
}
