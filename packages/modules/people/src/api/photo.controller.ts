import type { IncomingMessage } from 'node:http';

import {
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type {
  PersonPhotoFile,
  PersonPhotoUploaded,
  ReadPersonPhoto,
  UploadPersonPhoto,
} from '../application/photo.use-case.js';
import { PHOTO_MEDIA_TYPES } from '../domain/person-photo.js';

import { PeopleDispatcher } from './people-dispatcher.js';
import { photoBytesOf } from './photo-upload.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * A person's profile picture, kept by People (owner request 3 Dec 2026).
 *
 * Upload: the body is the picture itself, JPEG or PNG, with its type as `Content-Type`, at most
 * 1 MB; the bytes are checked against the type. Read: the picture as an image, for whoever may read
 * the person, with `nosniff` so a browser never treats it as anything else.
 */
@ApiTags('people')
@Controller({ path: 'people', version: '1' })
export class PersonPhotoController {
  public constructor(private readonly dispatcher: PeopleDispatcher) {}

  @Post(':personId/photo/file')
  @ApiOperation({ summary: 'Upload a profile picture (JPEG or PNG, at most 1 MB)' })
  @ApiConsumes(...PHOTO_MEDIA_TYPES)
  @ApiCreatedResponse({ description: '`{ personId, photoDocumentId }`' })
  public async upload(
    @Param('personId', ParseUUIDPipe) personId: string,
    @Req() request: IncomingMessage,
    @Headers('content-type') mediaType: string | undefined,
  ): Promise<PersonPhotoUploaded> {
    return unwrapOrThrow(
      await this.dispatcher.send<PersonPhotoUploaded, UploadPersonPhoto>({
        commandName: 'people.upload-person-photo',
        personId,
        mediaType: mediaType ?? '',
        content: await photoBytesOf(request),
      }),
    );
  }

  @Get(':personId/photo/file')
  @ApiOperation({ summary: 'The profile picture, as an image' })
  @ApiOkResponse({ description: 'image/jpeg or image/png. 404 when there is none to show.' })
  public async read(@Param('personId', ParseUUIDPipe) personId: string): Promise<StreamableFile> {
    const photo = unwrapOrThrow(
      await this.dispatcher.ask<PersonPhotoFile, ReadPersonPhoto>({
        queryName: 'people.read-person-photo',
        personId,
      }),
    );
    return new StreamableFile(Buffer.from(photo.content), {
      type: photo.mediaType,
      length: photo.content.byteLength,
      disposition: 'inline; filename="photo"',
    });
  }
}
