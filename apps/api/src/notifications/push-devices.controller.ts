import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  Inject,
  Post,
  Put,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiForbiddenResponse, ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { currentContext, isSystemContext, type UnitOfWork } from '@work/kernel';
import { IdentityPermissions, type IdentityRequestContext } from '@work/identity';

import { currentGrants } from '../identity/request-grants.js';
import { UNIT_OF_WORK } from '../persistence/database.module.js';

import { forgetPushDevice, registerPushDevice } from './push-devices.js';
import { ForgetPushDeviceBody, RegisterPushDeviceBody } from './push-devices.dto.js';

/**
 * This phone, for push notifications (ADR-0089). The Munaxa Work app calls `PUT` after sign-in and
 * whenever Firebase gives it a new token, and `POST forget` when the person signs out.
 *
 * **Only ever the caller's own phone.** No route accepts a membership: whose phone it is comes from
 * the authenticated membership the middleware resolved. Registering needs
 * `identity.preference.manage`, the permission a person already holds to choose their own language
 * (the employee and organisation administrator roles), because how one wants to be told is a
 * personal preference, not an administrative act.
 */
/** Who fixes punches, and so gets the morning's missed-punch alert for HR (owner, 9 Dec 2026). */
const HR_FIXES_PUNCHES = 'attendance.correct.direct';

@ApiTags('self-service')
@ApiForbiddenResponse({ description: 'The caller lacks identity.preference.manage.' })
@Controller({ path: 'me/push-device', version: '1' })
export class PushDevicesController {
  public constructor(@Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork) {}

  @Put()
  @HttpCode(204)
  @ApiOperation({ summary: 'Send my push notifications to this phone' })
  @ApiNoContentResponse({ description: 'Registered, or seen again.' })
  public async register(
    @Req() request: Request & IdentityRequestContext,
    @Body() body: RegisterPushDeviceBody,
  ): Promise<void> {
    const membershipId = this.callerMembership(request);
    await this.unitOfWork.execute((transaction) =>
      registerPushDevice(
        transaction,
        {
          membershipId,
          actor: actorOf(membershipId),
          token: body.token,
          platform: body.platform,
          ...(body.language === undefined ? {} : { language: body.language }),
          hrAttendance: currentGrants().has(HR_FIXES_PUNCHES),
        },
        new Date(),
      ),
    );
  }

  @Post('forget')
  @HttpCode(204)
  @ApiOperation({ summary: 'Stop sending my push notifications to this phone (sign-out)' })
  @ApiNoContentResponse({ description: 'Forgotten, or was not registered.' })
  public async forget(
    @Req() request: Request & IdentityRequestContext,
    @Body() body: ForgetPushDeviceBody,
  ): Promise<void> {
    const membershipId = this.callerMembership(request);
    await this.unitOfWork.execute((transaction) =>
      forgetPushDevice(transaction, membershipId, body.token),
    );
  }

  private callerMembership(request: IdentityRequestContext): string {
    const membership = request.membership;
    if (request.principal === undefined || membership === undefined) {
      throw new UnauthorizedException('Not authenticated.');
    }
    if (!currentGrants().has(IdentityPermissions.preferenceManage)) {
      throw new ForbiddenException(`Requires ${IdentityPermissions.preferenceManage}.`);
    }
    return membership.membershipId;
  }
}

/** The audit actor of this request, as every repository writes it. */
const actorOf = (membershipId: string): string => {
  const context = currentContext();
  if (context === undefined || isSystemContext(context) || !('actor' in context)) {
    return `membership:${membershipId}`;
  }
  return context.actor;
};
