import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsIn, IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';

/** `POST /api/v1/identity/employee-logins` (walkthrough C-1). */
export class AddEmployeeLoginBody {
  @ApiProperty({ description: 'The employment in this tenant the login is for.' })
  @IsUUID()
  public readonly employmentId!: string;

  @ApiPropertyOptional({
    description:
      "The person's own work or personal email address. Left out: the person has no email and signs in with the organisation and their employment number only (ADR-0083); the administrator gives them a setup code.",
  })
  @IsOptional()
  @IsEmail({ allow_display_name: false, require_tld: true })
  @Length(3, 254)
  public readonly email?: string;

  @ApiPropertyOptional({
    description: 'The name Identity shows administrators. Printable text, at most 200 characters.',
  })
  @IsOptional()
  @IsString()
  @Length(1, 200)
  // No control characters: a line break in a name is how a log line or header is forged.
  @Matches(/^\P{Cc}+$/u)
  public readonly displayName?: string;

  @ApiPropertyOptional({ enum: ['en', 'ar'], description: 'The language the invitation is in.' })
  @IsOptional()
  @IsIn(['en', 'ar'])
  public readonly locale?: 'en' | 'ar';
}

/** `GET /api/v1/identity/member-sign-ins?membershipIds=a,b` */
export class MemberSignInsQuery {
  @ApiProperty({ description: 'Up to 100 membership ids of this tenant, comma-separated.' })
  @IsString()
  @Matches(/^[0-9a-fA-F-]{36}(,[0-9a-fA-F-]{36}){0,99}$/)
  public readonly membershipIds!: string;
}
