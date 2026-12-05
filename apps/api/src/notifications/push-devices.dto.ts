import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';

/** A Firebase Cloud Messaging registration token: printable, no spaces. */
const TOKEN = /^[A-Za-z0-9_:.\-]+$/;

export class RegisterPushDeviceBody {
  @ApiProperty({ description: 'The Firebase Cloud Messaging token of this installation.' })
  @IsString()
  @Length(32, 4096)
  @Matches(TOKEN)
  public token!: string;

  @ApiProperty({ enum: ['android', 'ios'] })
  @IsIn(['android', 'ios'])
  public platform!: 'android' | 'ios';

  @ApiPropertyOptional({ enum: ['en', 'ar'], description: 'The language the app shows.' })
  @IsOptional()
  @IsIn(['en', 'ar'])
  public language?: 'en' | 'ar';
}

export class ForgetPushDeviceBody {
  @ApiProperty({ description: 'The token this phone registered.' })
  @IsString()
  @Length(32, 4096)
  @Matches(TOKEN)
  public token!: string;
}
