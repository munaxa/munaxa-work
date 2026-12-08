import { Controller, Get, Param, ParseUUIDPipe, Query, StreamableFile } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type {
  LeaveDocumentSummary,
  ListLeaveAttachments,
  ListMedicalLeaveAttachments,
  ListOwnLeaveAttachments,
  ListTeamLeaveAttachments,
} from '../application/attachment-list.js';
import type {
  LeaveAttachmentDownload,
  ReadLeaveAttachment,
  ReadMedicalLeaveAttachment,
  ReadOwnLeaveAttachment,
  ReadTeamLeaveAttachment,
} from '../application/attachment.use-case.js';

import { fileId, fileOf } from './document-files.js';
import { LeaveDispatcher } from './leave-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * Opening the document on a leave request (ADR-0086), through the door that fits the reader: the
 * employee's own, HR's register, the direct manager's team, and the company doctor's while the
 * request waits on the doctor (owner decision 2 Dec: the doctor, the direct manager and HR open it).
 *
 * Always sent as a download with the type checked at upload, so a file never renders on this
 * origin. A request the reader may not open, or one without a document, answers 404.
 */
@ApiTags('leave')
@ApiNotFoundResponse({ description: 'No such request this reader may open, or no document.' })
@ApiOkResponse({ description: 'The file, as a download.' })
@Controller({ version: '1' })
export class LeaveDocumentDownloadController {
  public constructor(private readonly dispatcher: LeaveDispatcher) {}

  @Get('me/leave/requests/:leaveRequestId/document')
  @ApiOperation({ summary: 'The document on my own leave request' })
  public async own(
    @Param('leaveRequestId', new ParseUUIDPipe()) leaveRequestId: string,
    @Query('file') file?: string,
  ): Promise<StreamableFile> {
    return this.open<ReadOwnLeaveAttachment>('leave.my-request-document', leaveRequestId, file);
  }

  @Get('leave/requests/:leaveRequestId/document')
  @ApiOperation({ summary: 'The document on a leave request (HR)' })
  public async register(
    @Param('leaveRequestId', new ParseUUIDPipe()) leaveRequestId: string,
    @Query('file') file?: string,
  ): Promise<StreamableFile> {
    return this.open<ReadLeaveAttachment>('leave.request-document', leaveRequestId, file);
  }

  @Get('my-team/leave/requests/:leaveRequestId/document')
  @ApiOperation({
    summary: 'The document on my direct report’s leave request',
  })
  public async team(
    @Param('leaveRequestId', new ParseUUIDPipe()) leaveRequestId: string,
    @Query('file') file?: string,
  ): Promise<StreamableFile> {
    return this.open<ReadTeamLeaveAttachment>('leave.team-request-document', leaveRequestId, file);
  }

  @Get('leave/approval-steps/company-doctor/requests/:leaveRequestId/document')
  @ApiOperation({ summary: 'The document on a request waiting for the company doctor' })
  public async medical(
    @Param('leaveRequestId', new ParseUUIDPipe()) leaveRequestId: string,
    @Query('file') file?: string,
  ): Promise<StreamableFile> {
    return this.open<ReadMedicalLeaveAttachment>(
      'leave.medical-request-document',
      leaveRequestId,
      file,
    );
  }

  @Get('me/leave/requests/:leaveRequestId/documents')
  @ApiOperation({ summary: 'The files on my own leave request: names only' })
  public async ownList(
    @Param('leaveRequestId', new ParseUUIDPipe()) leaveRequestId: string,
  ): Promise<readonly LeaveDocumentSummary[]> {
    return this.list<ListOwnLeaveAttachments>('leave.my-request-documents', leaveRequestId);
  }

  @Get('leave/requests/:leaveRequestId/documents')
  @ApiOperation({ summary: 'The files on a leave request (HR): names only' })
  public async registerList(
    @Param('leaveRequestId', new ParseUUIDPipe()) leaveRequestId: string,
  ): Promise<readonly LeaveDocumentSummary[]> {
    return this.list<ListLeaveAttachments>('leave.request-documents', leaveRequestId);
  }

  @Get('my-team/leave/requests/:leaveRequestId/documents')
  @ApiOperation({ summary: 'The files on my direct report’s leave request: names only' })
  public async teamList(
    @Param('leaveRequestId', new ParseUUIDPipe()) leaveRequestId: string,
  ): Promise<readonly LeaveDocumentSummary[]> {
    return this.list<ListTeamLeaveAttachments>('leave.team-request-documents', leaveRequestId);
  }

  @Get('leave/approval-steps/company-doctor/requests/:leaveRequestId/documents')
  @ApiOperation({ summary: 'The files on a request waiting for the company doctor: names only' })
  public async medicalList(
    @Param('leaveRequestId', new ParseUUIDPipe()) leaveRequestId: string,
  ): Promise<readonly LeaveDocumentSummary[]> {
    return this.list<ListMedicalLeaveAttachments>(
      'leave.medical-request-documents',
      leaveRequestId,
    );
  }

  private async open<
    TQuery extends { readonly queryName: string; readonly leaveRequestId: string },
  >(
    queryName: TQuery['queryName'],
    leaveRequestId: string,
    file: string | undefined,
  ): Promise<StreamableFile> {
    return fileOf(
      unwrapOrThrow(
        await this.dispatcher.ask<LeaveAttachmentDownload, TQuery>({
          queryName,
          leaveRequestId,
          ...(file === undefined ? {} : { attachmentId: fileId(file) }),
        } as unknown as TQuery),
      ),
    );
  }

  private async list<
    TQuery extends { readonly queryName: string; readonly leaveRequestId: string },
  >(
    queryName: TQuery['queryName'],
    leaveRequestId: string,
  ): Promise<readonly LeaveDocumentSummary[]> {
    return unwrapOrThrow(
      await this.dispatcher.ask<readonly LeaveDocumentSummary[], TQuery>({
        queryName,
        leaveRequestId,
      } as TQuery),
    );
  }
}
