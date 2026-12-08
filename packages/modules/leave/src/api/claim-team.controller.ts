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
  ReadTeamClaimDocument,
  ReadTeamClaims,
} from '../application/claim-queries.js';
import type { ClaimChanged, DecideClaim } from '../application/claim.use-case.js';
import type { ClaimStateName } from '../domain/leave-claim.js';
import type { Decision } from '../domain/leave-vocabulary.js';

import { fileId, fileOf } from './document-files.js';
import { DecideBody } from './leave.dto.js';
import { LeaveDispatcher } from './leave-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * The direct manager's door to their reports' overtime and reimbursement claims (ADR-0087): read,
 * decide on the manager's step, and open the document. A claim of anyone else is 404.
 */
@ApiTags('self-service')
@ApiNotFoundResponse({ description: 'No such claim through this door.' })
@Controller({ version: '1' })
export class ClaimTeamController {
  public constructor(private readonly dispatcher: LeaveDispatcher) {}

  @Get('my-team/leave/claims')
  @ApiOperation({ summary: 'My direct reports’ overtime and reimbursement claims' })
  public async team(@Query('state') state?: string): Promise<readonly ClaimView[]> {
    return unwrapOrThrow(
      await this.dispatcher.ask<readonly ClaimView[], ReadTeamClaims>({
        queryName: 'leave.team-claims',
        ...(state === undefined ? {} : { state: state as ClaimStateName }),
      }),
    );
  }

  @Post('my-team/leave/claims/:claimId/decision')
  @ApiOperation({ summary: 'Decide a direct report’s claim, on the manager’s step' })
  public async decideTeam(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: DecideBody,
  ): Promise<ClaimChanged> {
    return unwrapOrThrow(
      await this.dispatcher.send<ClaimChanged, DecideClaim<'leave.decide-team-claim'>>({
        commandName: 'leave.decide-team-claim',
        claimId,
        decision: body.decision as Decision,
        ...(body.comment === undefined ? {} : { comment: body.comment }),
        expectedVersion: body.expectedVersion,
      }),
    );
  }

  @Get('my-team/leave/claims/:claimId/document')
  @ApiOperation({ summary: 'The document on a direct report’s claim' })
  public async teamDocument(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Query('file') file?: string,
  ): Promise<StreamableFile> {
    return fileOf(
      unwrapOrThrow(
        await this.dispatcher.ask<LeaveAttachmentDownload, ReadTeamClaimDocument>({
          queryName: 'leave.team-claim-document',
          claimId,
          ...(file === undefined ? {} : { attachmentId: fileId(file) }),
        }),
      ),
    );
  }
}
