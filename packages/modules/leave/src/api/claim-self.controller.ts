import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiNotFoundResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { LeaveAttachmentDownload } from '../application/attachment.use-case.js';
import type {
  ClaimView,
  ReadOwnClaimDocument,
  ReadOwnClaims,
} from '../application/claim-queries.js';
import type { ClaimTypeView, ReadOwnClaimTypes } from '../application/claim-types.use-case.js';
import type {
  ClaimChanged,
  RaiseOwnClaim,
  WithdrawOwnClaim,
} from '../application/claim.use-case.js';
import { isClaimKind } from '../domain/leave-claim.js';

import { OwnClaimBody, WithdrawClaimBody } from './claim.dto.js';
import { fileId, fileOf } from './document-files.js';
import { LeaveDispatcher } from './leave-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * The employee's own overtime and reimbursement claims (ADR-0087). The employee and the job come
 * from the signed-in person; a claim that is not theirs is 404.
 */
@ApiTags('self-service')
@ApiNotFoundResponse({ description: 'No such claim through this door.' })
@Controller({ version: '1' })
export class ClaimSelfServiceController {
  public constructor(private readonly dispatcher: LeaveDispatcher) {}

  @Get('me/leave/claim-types')
  @ApiOperation({ summary: 'The overtime and expense types I can claim' })
  public async types(@Query('kind') kind?: string): Promise<readonly ClaimTypeView[]> {
    return unwrapOrThrow(
      await this.dispatcher.ask<readonly ClaimTypeView[], ReadOwnClaimTypes>({
        queryName: 'leave.my-claim-types',
        ...(isClaimKind(kind) ? { kind } : {}),
      }),
    );
  }

  @Get('me/leave/claims')
  @ApiOperation({ summary: 'My overtime and reimbursement claims, newest first' })
  public async mine(): Promise<readonly ClaimView[]> {
    return unwrapOrThrow(
      await this.dispatcher.ask<readonly ClaimView[], ReadOwnClaims>({
        queryName: 'leave.my-claims',
      }),
    );
  }

  @Post('me/leave/claims')
  @ApiOperation({ summary: 'Claim overtime or a reimbursement' })
  public async raise(@Body() body: OwnClaimBody): Promise<ClaimChanged> {
    return unwrapOrThrow(
      await this.dispatcher.send<ClaimChanged, RaiseOwnClaim>({
        commandName: 'leave.raise-own-claim',
        ...body,
      }),
    );
  }

  @Post('me/leave/claims/:claimId/withdrawal')
  @ApiOperation({ summary: 'Take back my claim while it waits for a decision' })
  public async withdraw(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: WithdrawClaimBody,
  ): Promise<ClaimChanged> {
    return unwrapOrThrow(
      await this.dispatcher.send<ClaimChanged, WithdrawOwnClaim>({
        commandName: 'leave.withdraw-own-claim',
        claimId,
        expectedVersion: body.expectedVersion,
      }),
    );
  }

  @Get('me/leave/claims/:claimId/document')
  @ApiOperation({ summary: 'The document on my claim' })
  public async ownDocument(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Query('file') file?: string,
  ): Promise<StreamableFile> {
    return fileOf(
      unwrapOrThrow(
        await this.dispatcher.ask<LeaveAttachmentDownload, ReadOwnClaimDocument>({
          queryName: 'leave.my-claim-document',
          claimId,
          ...(file === undefined ? {} : { attachmentId: fileId(file) }),
        }),
      ),
    );
  }
}
