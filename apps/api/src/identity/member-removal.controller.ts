import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  ValidationPipe,
} from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { REMOVAL_REASON_MAX } from '@work/identity';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';

import { MemberRemovalService } from './member-removal.service.js';

export { MemberRemovalService } from './member-removal.service.js';

/** "Remove from company" for an outside person (owner, 16 Dec 2026); the rules are in the service. */

export class RemoveMemberBody {
  @IsString()
  @MinLength(1)
  @MaxLength(REMOVAL_REASON_MAX)
  public reason!: string;
}

@ApiTags('identity')
@ApiForbiddenResponse({
  description: 'Requires identity.membership.manage, or `work.mfa_required`.',
})
@Controller({ path: 'identity', version: '1' })
export class MemberRemovalController {
  public constructor(
    @Inject(MemberRemovalService) private readonly removals: MemberRemovalService,
  ) {}

  @Post('members/:membershipId/removal')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Remove an outside person from the company: every Work role, then the membership',
  })
  @ApiOkResponse({ description: '`{ membershipId, rolesRemoved, status: "ended" }`' })
  public async remove(
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Body(
      new ValidationPipe({
        expectedType: RemoveMemberBody,
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    )
    body: RemoveMemberBody,
    @Req() request: Request,
  ): Promise<Record<string, unknown>> {
    return this.removals.remove(request, membershipId, body.reason.trim());
  }
}
