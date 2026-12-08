import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiForbiddenResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type {
  MarkAnnouncementRead,
  ReadMyAnnouncements,
} from '../application/announcements-queries.js';

import { AnnouncementsDispatcher } from './announcements-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/** The caller's own announcements, from the verified membership (`announcements.announcement.read-own`). */
@ApiTags('self-service')
@ApiForbiddenResponse({ description: 'The caller lacks announcements.announcement.read-own.' })
@Controller({ path: 'me/announcements', version: '1' })
export class MyAnnouncementsController {
  public constructor(private readonly dispatcher: AnnouncementsDispatcher) {}

  @Get()
  @ApiOperation({ summary: 'Announcements meant for me, newest first, with my own read mark' })
  public async mine(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMyAnnouncements>({
        queryName: 'announcements.mine',
      }),
    );
  }

  @Post(':announcementId/read')
  @HttpCode(200)
  @ApiOperation({ summary: 'I opened it: take the dot off my list' })
  public async markRead(
    @Param('announcementId', ParseUUIDPipe) announcementId: string,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, MarkAnnouncementRead>({
        commandName: 'announcements.mark-read',
        announcementId,
      }),
    );
  }
}
