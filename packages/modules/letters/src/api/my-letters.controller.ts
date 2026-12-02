import { Body, Controller, Get, Post } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';

import type { ReadMyLetters, RequestMyLetter } from '../application/self-service.use-case.js';

import { LettersDispatcher } from './letters-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/** What the Work app sends to ask for a letter. No employment and no person: the server knows. */
export class RequestMyLetterBody {
  @ApiProperty({ description: 'A letter type HR offers to employees.' })
  @IsUUID()
  public readonly letterTemplateId!: string;

  @ApiProperty({ enum: ['en', 'ar'] })
  @IsIn(['en', 'ar'])
  public readonly locale!: string;

  @ApiPropertyOptional({ example: 'Bank account opening' })
  @IsOptional()
  @IsString()
  @Length(1, 200)
  public readonly purpose?: string;

  @ApiPropertyOptional({ example: 'Arab Bank' })
  @IsOptional()
  @IsString()
  @Length(1, 200)
  public readonly addressee?: string;
}

/**
 * The Work app's letters: the ones I asked for, and asking for one HR offers to employees.
 *
 * **No route here accepts an employment or a person.** Whose letters they are comes from the
 * authenticated membership, resolved on the server. Gated by `letter.request-own`, which the
 * employee role holds instead of `letter.request` and `letter.read`.
 */
@ApiTags('self-service')
@ApiForbiddenResponse({ description: 'The caller lacks letter.request-own.' })
@Controller({ path: 'me/letters', version: '1' })
export class MyLettersController {
  public constructor(private readonly dispatcher: LettersDispatcher) {}

  @Get()
  @ApiOperation({ summary: 'My letter requests, newest first, and the letter types I may ask for' })
  @ApiOkResponse({ description: 'No approval chain, no letter content and no verification token.' })
  public async read(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMyLetters>({ queryName: 'letters.my-letters' }),
    );
  }

  @Post('requests')
  @ApiOperation({ summary: 'Ask for a letter. The letter type decides whether HR approves it' })
  @ApiNotFoundResponse({ description: 'No such letter type offered to employees.' })
  @ApiConflictResponse({ description: 'No employment is linked to this sign-in.' })
  public async request(@Body() body: RequestMyLetterBody): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, RequestMyLetter>({
        commandName: 'letters.request-own',
        letterTemplateId: body.letterTemplateId,
        locale: body.locale,
        ...(body.purpose === undefined ? {} : { purpose: body.purpose }),
        ...(body.addressee === undefined ? {} : { addressee: body.addressee }),
      }),
    );
  }
}
