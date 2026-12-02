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
  ReadTeamClaimDocument,
  ReadTeamClaims,
} from '../application/claim-queries.js';
import type { ClaimTypeView, ReadOwnClaimTypes } from '../application/claim-types.use-case.js';
import type {
  ClaimChanged,
  DecideClaim,
  RaiseOwnClaim,
  WithdrawOwnClaim,
} from '../application/claim.use-case.js';
import type { ClaimStateName } from '../domain/leave-claim.js';
import type { Decision } from '../domain/leave-vocabulary.js';

import { OwnClaimBody, WithdrawClaimBody } from './claim.dto.js';
import { fileOf } from './document-files.js';
import { DecideBody } from './leave.dto.js';
import { LeaveDispatcher } from './leave-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * The employee's own overtime and reimbursement claims, and the direct manager's door to their
 * reports' claims (ADR-0087). The employee, the job and the decider come from the signed-in
 * person; a claim the door does not reach is 404.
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
        ...(kind === 'overtime' || kind === 'expense' ? { kind: kind } : {}),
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
  ): Promise<StreamableFile> {
    return fileOf(
      unwrapOrThrow(
        await this.dispatcher.ask<LeaveAttachmentDownload, ReadOwnClaimDocument>({
          queryName: 'leave.my-claim-document',
          claimId,
        }),
      ),
    );
  }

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
  ): Promise<StreamableFile> {
    return fileOf(
      unwrapOrThrow(
        await this.dispatcher.ask<LeaveAttachmentDownload, ReadTeamClaimDocument>({
          queryName: 'leave.team-claim-document',
          claimId,
        }),
      ),
    );
  }
}
