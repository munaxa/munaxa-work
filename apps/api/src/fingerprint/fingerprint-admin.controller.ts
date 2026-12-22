import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { DeviceNumberBody, DeviceSettingBody, NewConnectorKeyBody } from './connector.dto.js';
import { FingerprintAdminService } from './fingerprint-admin.service.js';

/**
 * Attendance > Fingerprint devices in Work admin, as the signed-in person.
 *
 *     GET    /api/v1/attendance/fingerprint                       keys, status, unmatched numbers
 *     POST   /api/v1/attendance/fingerprint/keys                  a new key, shown once
 *     DELETE /api/v1/attendance/fingerprint/keys/:keyId           revoke a key
 *     PUT    /api/v1/attendance/fingerprint/settings              own device numbers on or off
 *     PUT    /api/v1/attendance/fingerprint/numbers/:employmentId a person's own device number
 *     DELETE /api/v1/attendance/fingerprint/numbers/:employmentId back to the employee number
 *     PUT    /api/v1/attendance/fingerprint/unmatched/:id/ignore ignore a number (not an employee)
 *     DELETE /api/v1/attendance/fingerprint/unmatched/:id/ignore stop ignoring it
 */
@ApiTags('attendance')
@ApiForbiddenResponse({ description: 'Requires `attendance.policy.manage`.' })
@Controller({ path: 'attendance/fingerprint', version: '1' })
export class FingerprintAdminController {
  public constructor(
    @Inject(FingerprintAdminService) private readonly admin: FingerprintAdminService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Fingerprint devices: keys, connector status, unmatched numbers' })
  @ApiOkResponse({ description: 'The page in one read.' })
  public async view(): Promise<unknown> {
    return this.admin.view();
  }

  @Post('keys')
  @HttpCode(201)
  @ApiOperation({ summary: 'Make a connection key for a site. The key is shown only here.' })
  @ApiOkResponse({ description: '`{ id, key, hint }`' })
  public async createKey(@Body() body: NewConnectorKeyBody): Promise<unknown> {
    return this.admin.createKey(body);
  }

  @Delete('keys/:keyId')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke a connection key; its connector stops at once' })
  @ApiOkResponse({ description: '`{ id, revoked: true }`' })
  public async revokeKey(@Param('keyId', ParseUUIDPipe) keyId: string): Promise<unknown> {
    return this.admin.revokeKey(keyId);
  }

  @Put('settings')
  @HttpCode(200)
  @ApiOperation({ summary: "Whether the company's devices use their own numbers" })
  @ApiOkResponse({ description: '`{ ownNumbers }`' })
  public async settings(@Body() body: DeviceSettingBody): Promise<unknown> {
    return this.admin.setOwnNumbers(body.ownNumbers);
  }

  @Put('numbers/:employmentId')
  @HttpCode(200)
  @ApiOperation({ summary: "Set a person's own device number" })
  @ApiOkResponse({ description: '`{ employmentId, deviceNumber }`' })
  public async setNumber(
    @Param('employmentId', ParseUUIDPipe) employmentId: string,
    @Body() body: DeviceNumberBody,
  ): Promise<unknown> {
    return this.admin.setNumber(employmentId, body.deviceNumber);
  }

  @Delete('numbers/:employmentId')
  @HttpCode(200)
  @ApiOperation({ summary: "Back to the employee number's digits" })
  @ApiOkResponse({ description: '`{ employmentId }`' })
  public async clearNumber(
    @Param('employmentId', ParseUUIDPipe) employmentId: string,
  ): Promise<unknown> {
    return this.admin.clearNumber(employmentId);
  }

  @Put('unmatched/:id/ignore')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Ignore a device number that is not an employee; its punches are dropped',
  })
  @ApiOkResponse({ description: '`{ id, ignored: true }`' })
  public async ignore(@Param('id', ParseUUIDPipe) id: string): Promise<unknown> {
    return this.admin.ignoreNumber(id, true);
  }

  @Delete('unmatched/:id/ignore')
  @HttpCode(200)
  @ApiOperation({ summary: 'Stop ignoring a device number' })
  @ApiOkResponse({ description: '`{ id, ignored: false }`' })
  public async stopIgnoring(@Param('id', ParseUUIDPipe) id: string): Promise<unknown> {
    return this.admin.ignoreNumber(id, false);
  }
}
