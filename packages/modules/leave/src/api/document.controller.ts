import type { IncomingMessage } from 'node:http';

import { Controller, Headers, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiConsumes, ApiCreatedResponse, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';

import type {
  LeaveAttachmentUploaded,
  UploadLeaveAttachment,
  UploadOwnLeaveAttachment,
} from '../application/attachment.use-case.js';

import { FILE_TYPES, bytesOf, nameOf } from './document-files.js';
import { LeaveDispatcher } from './leave-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * Uploading a document for a leave request (ADR-0086): upload it first, then name it as
 * `attachmentId` when raising the request.
 *
 * The body is the file itself, with its type as `Content-Type` (PDF, JPEG or PNG) and its name,
 * URI-encoded, in `X-File-Name`. At most 5 MB; the bytes are checked against the declared type.
 */
@ApiTags('leave')
@Controller({ version: '1' })
export class LeaveDocumentController {
  public constructor(private readonly dispatcher: LeaveDispatcher) {}

  @Post('me/leave/documents')
  @ApiOperation({ summary: 'Upload a document for a leave request I am about to ask for' })
  @ApiConsumes(...FILE_TYPES)
  @ApiHeader({ name: 'X-File-Name', description: 'The file name, URI-encoded.' })
  @ApiCreatedResponse({ description: '`{ attachmentId, fileName, mediaType, sizeBytes }`' })
  public async uploadOwn(
    @Req() request: IncomingMessage,
    @Headers('content-type') mediaType: string | undefined,
    @Headers('x-file-name') fileName: string | undefined,
  ): Promise<LeaveAttachmentUploaded> {
    return unwrapOrThrow(
      await this.dispatcher.send<LeaveAttachmentUploaded, UploadOwnLeaveAttachment>({
        commandName: 'leave.upload-own-attachment',
        fileName: nameOf(fileName),
        mediaType: mediaType ?? '',
        content: await bytesOf(request),
      }),
    );
  }

  @Post('leave/documents')
  @ApiOperation({ summary: 'Upload a document for leave HR is about to raise for an employee' })
  @ApiConsumes(...FILE_TYPES)
  @ApiHeader({ name: 'X-File-Name', description: 'The file name, URI-encoded.' })
  @ApiCreatedResponse({ description: '`{ attachmentId, fileName, mediaType, sizeBytes }`' })
  public async upload(
    @Query('employmentId', new ParseUUIDPipe()) employmentId: string,
    @Req() request: IncomingMessage,
    @Headers('content-type') mediaType: string | undefined,
    @Headers('x-file-name') fileName: string | undefined,
  ): Promise<LeaveAttachmentUploaded> {
    return unwrapOrThrow(
      await this.dispatcher.send<LeaveAttachmentUploaded, UploadLeaveAttachment>({
        commandName: 'leave.upload-attachment',
        employmentId,
        fileName: nameOf(fileName),
        mediaType: mediaType ?? '',
        content: await bytesOf(request),
      }),
    );
  }
}
