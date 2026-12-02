import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';

/** `POST /api/v1/identity/colleagues` (new-customer walkthrough E2). */
export class InviteColleagueBody {
  @ApiProperty({ description: "The colleague's own work email address." })
  @IsEmail({ allow_display_name: false, require_tld: true })
  @Length(3, 254)
  public readonly email!: string;

  @ApiProperty({ description: 'Their name, as administrators see it. At most 200 characters.' })
  @IsString()
  @Length(1, 200)
  // No control characters: a line break in a name is how a log line or header is forged.
  @Matches(/^\P{Cc}+$/u)
  public readonly displayName!: string;

  @ApiProperty({ description: 'One Work role key, for example `work-hr-admin`.' })
  @IsString()
  @Matches(/^work-[a-z0-9-]{1,59}$/)
  public readonly role!: string;

  @ApiPropertyOptional({ enum: ['en', 'ar'], description: 'The language the invitation is in.' })
  @IsOptional()
  @IsIn(['en', 'ar'])
  public readonly locale?: 'en' | 'ar';
}
