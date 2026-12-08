import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

/** An employee's bank account for the salary transfer list (ADR-0096). */
export class RecordBankAccountBody {
  /** Spaces and lower case are accepted and removed; the check digits are verified. */
  @ApiProperty({ example: 'JO94 CBJO 0010 0000 0000 0131 0003 02' })
  @IsString()
  @MaxLength(68)
  public readonly iban!: string;

  /** The name the bank holds the account in. */
  @ApiProperty({ example: 'Layla Haddad' })
  @IsString()
  @MaxLength(140)
  public readonly accountHolder!: string;

  @ApiPropertyOptional({ example: 'Example Bank' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  public readonly bankName?: string;

  /** The version last read. Absent when recording the first; a stale one answers 409. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  public readonly expectedVersion?: number;
}
