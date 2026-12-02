import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type {
  ChangeWorkSiteCommand,
  DefineWorkSiteCommand,
  ListWorkSites,
  RemoveWorkSiteCommand,
  SetSiteRuleCommand,
} from '../application/work-site.use-case.js';

import { AttendanceDispatcher } from './attendance-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';
import { ChangeWorkSiteBody, DefineWorkSiteBody, SetSiteRuleBody } from './work-site.dto.js';

/**
 * Where people may clock in (ADR-0084): the company's work sites and who is checked against which.
 * Every route needs `attendance.policy.manage`.
 */
@ApiTags('attendance')
@ApiForbiddenResponse({ description: 'The caller lacks attendance.policy.manage.' })
@ApiNotFoundResponse({ description: 'No such site or employment in this tenant.' })
@Controller({ path: 'attendance/work-sites', version: '1' })
export class AttendanceWorkSiteController {
  public constructor(private readonly dispatcher: AttendanceDispatcher) {}

  @Get()
  @ApiOperation({ summary: 'Work sites, and who is held to one site or not checked' })
  @ApiOkResponse({ description: '`checking` is false while no site is active.' })
  public async list(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ListWorkSites>({
        queryName: 'attendance.list-work-sites',
      }),
    );
  }

  @Post()
  @ApiOperation({ summary: 'Add a work site: a name, a centre and a radius' })
  public async define(@Body() body: DefineWorkSiteBody): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, DefineWorkSiteCommand>({
        commandName: 'attendance.define-work-site',
        name: body.name,
        latitude: body.latitude,
        longitude: body.longitude,
        ...(body.radiusMetres === undefined ? {} : { radiusMetres: body.radiusMetres }),
      }),
    );
  }

  @Put(':siteId')
  @ApiOperation({ summary: 'Change a work site, or switch it off or on' })
  @ApiConflictResponse({ description: 'The site changed since it was read.' })
  public async change(
    @Param('siteId', ParseUUIDPipe) siteId: string,
    @Body() body: ChangeWorkSiteBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, ChangeWorkSiteCommand>({
        commandName: 'attendance.change-work-site',
        siteId,
        expectedVersion: body.expectedVersion,
        name: body.name,
        latitude: body.latitude,
        longitude: body.longitude,
        radiusMetres: body.radiusMetres,
        active: body.active,
      }),
    );
  }

  @Delete(':siteId')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove a work site. People held to it may then use any active site' })
  @ApiConflictResponse({ description: 'The site changed since it was read.' })
  public async remove(
    @Param('siteId', ParseUUIDPipe) siteId: string,
    @Query('expectedVersion', ParseIntPipe) expectedVersion: number,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, RemoveWorkSiteCommand>({
        commandName: 'attendance.remove-work-site',
        siteId,
        expectedVersion,
      }),
    );
  }

  @Put('people/:employmentId')
  @ApiOperation({
    summary: 'Hold one person to a site, let them use any site, or mark them remote',
  })
  public async setRule(
    @Param('employmentId', ParseUUIDPipe) employmentId: string,
    @Body() body: SetSiteRuleBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, SetSiteRuleCommand>({
        commandName: 'attendance.set-site-rule',
        employmentId,
        choice: body.choice,
        ...(body.siteId === undefined ? {} : { siteId: body.siteId }),
      }),
    );
  }
}
