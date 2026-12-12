import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsISO8601, IsOptional, Max, Min } from 'class-validator';

/** The company provident fund's terms from a date (ADR-0100). */
export class RecordProvidentFundBody {
  /** The employee's share, in basis points of the base (2% = 200). */
  @ApiProperty({ example: 200 })
  @IsInt()
  @Min(0)
  @Max(10_000)
  public readonly employeeBasisPoints!: number;

  /** The company's share, paid on top of the salary, in basis points of the base. */
  @ApiProperty({ example: 200 })
  @IsInt()
  @Min(0)
  @Max(10_000)
  public readonly employerBasisPoints!: number;

  /** `basic`: the basic salary only. `fixed_pay`: all fixed monthly pay. */
  @ApiProperty({ enum: ['basic', 'fixed_pay'] })
  @IsIn(['basic', 'fixed_pay'])
  public readonly base!: 'basic' | 'fixed_pay';

  @ApiProperty({ example: '2026-01-01' })
  @IsISO8601({ strict: true })
  public readonly effectiveFrom!: string;

  /** The version last read. Absent when setting the fund up; a stale one answers 409. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  public readonly expectedVersion?: number;
}

/** One employee in the fund from a date, and to a date once they leave it. */
export class RecordProvidentMemberBody {
  @ApiProperty({ example: '2026-01-01' })
  @IsISO8601({ strict: true })
  public readonly joinedOn!: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsISO8601({ strict: true })
  public readonly leftOn?: string;

  /** The version last read. Absent when adding the employee; a stale one answers 409. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  public readonly expectedVersion?: number;
}
