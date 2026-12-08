import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import {
  AUDIENCE_KINDS,
  DELIVERIES,
  MAX_AUDIENCE_IDS,
  MAX_BODY,
  MAX_TITLE,
} from '../domain/announcement.js';

/** A title in each language HR writes it in. At least one is needed; the rule says which. */
export class AnnouncementTitleBody {
  @ApiPropertyOptional({ maxLength: MAX_TITLE, example: 'Office closed on Thursday' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_TITLE)
  public en?: string;

  @ApiPropertyOptional({ maxLength: MAX_TITLE, example: 'إغلاق المكتب يوم الخميس' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_TITLE)
  public ar?: string;
}

/** The message in each language HR writes it in. */
export class AnnouncementTextBody {
  @ApiPropertyOptional({ maxLength: MAX_BODY })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_BODY)
  public en?: string;

  @ApiPropertyOptional({ maxLength: MAX_BODY })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_BODY)
  public ar?: string;
}

/** Who gets it: everyone, or some departments (with the units under them), or some work sites. */
export class AnnouncementAudienceBody {
  @ApiProperty({ enum: AUDIENCE_KINDS })
  @IsIn(AUDIENCE_KINDS)
  public kind!: string;

  @ApiProperty({ type: [String], format: 'uuid', maxItems: MAX_AUDIENCE_IDS })
  @IsArray()
  @ArrayMaxSize(MAX_AUDIENCE_IDS)
  @IsUUID('all', { each: true })
  public ids!: string[];
}

/** Writing or changing an announcement, and how it goes out. */
export class WriteAnnouncementBody {
  @ApiProperty({ type: AnnouncementTitleBody })
  @ValidateNested()
  @Type(() => AnnouncementTitleBody)
  public title!: AnnouncementTitleBody;

  @ApiProperty({ type: AnnouncementTextBody })
  @ValidateNested()
  @Type(() => AnnouncementTextBody)
  public body!: AnnouncementTextBody;

  @ApiProperty({ type: AnnouncementAudienceBody })
  @ValidateNested()
  @Type(() => AnnouncementAudienceBody)
  public audience!: AnnouncementAudienceBody;

  @ApiProperty({ enum: DELIVERIES, description: 'Save as draft, send now, or send later.' })
  @IsIn(DELIVERIES)
  public delivery!: string;

  @ApiPropertyOptional({ format: 'date-time', description: 'When to send it, for `later`.' })
  @IsOptional()
  @IsISO8601()
  public publishAt?: string;
}

/** Changing one that has not gone out yet. */
export class UpdateAnnouncementBody extends WriteAnnouncementBody {
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  public expectedVersion!: number;
}

/** Withdrawing one: it leaves everybody's list. */
export class WithdrawAnnouncementBody {
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  public expectedVersion!: number;
}

/** How many people an audience reaches today, shown beside the chips while HR writes. */
export class AudienceSizeBody {
  @ApiProperty({ type: AnnouncementAudienceBody })
  @ValidateNested()
  @Type(() => AnnouncementAudienceBody)
  public audience!: AnnouncementAudienceBody;
}
