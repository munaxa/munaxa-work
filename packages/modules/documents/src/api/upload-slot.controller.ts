import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { RequestUploadSlotCommand } from '../application/upload-slot.use-case.js';

import { UploadSlotBody } from './documents.dto.js';
import { DocumentsDispatcher } from './documents-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * Where to upload a file before recording it as a version (H-6).
 *
 * Its own controller, declared **first**: its one route is the literal `documents/upload-slots`,
 * which a `:documentId` route registered earlier would otherwise swallow.
 */
@ApiTags('documents')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@Controller({ path: 'documents/upload-slots', version: '1' })
export class DocumentUploadSlotController {
  public constructor(private readonly dispatcher: DocumentsDispatcher) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'A one-time upload slot: a storage key minted for this tenant and a short-lived form ' +
      'upload for it. `available: false` when the deployment has no file storage',
  })
  @ApiOkResponse({
    description:
      'Send the file to `url` as multipart/form-data with every entry of `fields` and then the ' +
      'file as `file`, within `expiresInSeconds` and at most `maxBytes`. Then add the version ' +
      'with `storageReference`.',
  })
  public async requestSlot(@Body() body: UploadSlotBody): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, RequestUploadSlotCommand>({
        commandName: 'documents.request-upload-slot',
        ...body,
      }),
    );
  }
}
