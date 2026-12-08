import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiForbiddenResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type {
  CreateAnnouncement,
  UpdateAnnouncement,
  WithdrawAnnouncement,
} from '../application/announcement.use-case.js';
import type {
  AudienceSize,
  ListAnnouncements,
  ReadAnnouncement,
} from '../application/announcements-queries.js';
import type { Audience } from '../domain/announcement.js';

import {
  AudienceSizeBody,
  UpdateAnnouncementBody,
  WithdrawAnnouncementBody,
  WriteAnnouncementBody,
} from './announcements.dto.js';
import { AnnouncementsDispatcher } from './announcements-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

const written = (body: WriteAnnouncementBody) => ({
  title: { ...body.title },
  body: { ...body.body },
  audience: { kind: body.audience.kind, ids: [...body.audience.ids] } as Audience,
  delivery: body.delivery,
  ...(body.publishAt === undefined ? {} : { publishAt: body.publishAt }),
});

/**
 * Announcements HR writes (owner, 8 Dec 2026), under `announcements.announcement.manage`. There is
 * no read count anywhere here: the owner chose none.
 */
@ApiTags('announcements')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@Controller({ path: 'announcements', version: '1' })
export class AnnouncementsController {
  public constructor(private readonly dispatcher: AnnouncementsDispatcher) {}

  @Get()
  @ApiOperation({ summary: 'Announcements, newest first: drafts, scheduled, sent, withdrawn' })
  public async list(
    @Query('state') state?: string,
    @Query('page') page?: string,
    @Query('size') size?: string,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ListAnnouncements>({
        queryName: 'announcements.list',
        ...(state === undefined ? {} : { state }),
        ...(page === undefined ? {} : { page: Number(page) }),
        ...(size === undefined ? {} : { size: Number(size) }),
      }),
    );
  }

  @Post()
  @ApiOperation({ summary: 'Write an announcement: save a draft, send now, or send later' })
  public async create(@Body() body: WriteAnnouncementBody): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, CreateAnnouncement>({
        commandName: 'announcements.create',
        ...written(body),
      }),
    );
  }

  @Post('audience-size')
  @HttpCode(200)
  @ApiOperation({ summary: 'How many people an audience reaches today' })
  public async audienceSize(@Body() body: AudienceSizeBody): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, AudienceSize>({
        queryName: 'announcements.audience-size',
        audience: { kind: body.audience.kind, ids: [...body.audience.ids] } as Audience,
      }),
    );
  }

  @Get(':announcementId')
  @ApiOperation({ summary: 'One announcement, to read or change before it goes out' })
  public async read(
    @Param('announcementId', ParseUUIDPipe) announcementId: string,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadAnnouncement>({
        queryName: 'announcements.read',
        announcementId,
      }),
    );
  }

  @Put(':announcementId')
  @ApiOperation({ summary: 'Change a draft or scheduled announcement, or send it' })
  public async update(
    @Param('announcementId', ParseUUIDPipe) announcementId: string,
    @Body() body: UpdateAnnouncementBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, UpdateAnnouncement>({
        commandName: 'announcements.update',
        announcementId,
        expectedVersion: body.expectedVersion,
        ...written(body),
      }),
    );
  }

  @Post(':announcementId/withdraw')
  @HttpCode(200)
  @ApiOperation({ summary: 'Withdraw an announcement: it leaves everybody’s list' })
  public async withdraw(
    @Param('announcementId', ParseUUIDPipe) announcementId: string,
    @Body() body: WithdrawAnnouncementBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, WithdrawAnnouncement>({
        commandName: 'announcements.withdraw',
        announcementId,
        expectedVersion: body.expectedVersion,
      }),
    );
  }
}
