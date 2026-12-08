import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiNotFoundResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { LeaveAttachmentDownload } from '../application/attachment.use-case.js';
import type {
  ClaimView,
  ReadClaimDocumentRegister,
  ReadClaimsRegister,
} from '../application/claim-queries.js';
import type {
  AddUsualClaimTypes,
  ChangeClaimType,
  ClaimTypeView,
  DefineClaimType,
  ReadClaimTypesRegister,
} from '../application/claim-types.use-case.js';
import type { ClaimChanged, DecideClaim } from '../application/claim.use-case.js';
import type { ClaimKind, ClaimStateName } from '../domain/leave-claim.js';
import type { Decision } from '../domain/leave-vocabulary.js';

import { ChangeClaimTypeBody, DefineClaimTypeBody } from './claim.dto.js';
import { fileId, fileOf } from './document-files.js';
import { DecideBody } from './leave.dto.js';
import { LeaveDispatcher } from './leave-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * HR's side of overtime and reimbursement claims (ADR-0087): the types a company offers, the
 * register of claims, the HR officer's decision on the HR step, and the document on a claim.
 */
@ApiTags('leave')
@ApiNotFoundResponse({ description: 'No such claim or claim type.' })
@Controller({ path: 'leave', version: '1' })
export class ClaimAdministrationController {
  public constructor(private readonly dispatcher: LeaveDispatcher) {}

  @Get('claim-types')
  @ApiOperation({ summary: 'Every overtime and expense type, switched off ones included' })
  public async types(): Promise<readonly ClaimTypeView[]> {
    return unwrapOrThrow(
      await this.dispatcher.ask<readonly ClaimTypeView[], ReadClaimTypesRegister>({
        queryName: 'leave.claim-types',
      }),
    );
  }

  @Post('claim-types')
  @ApiOperation({ summary: 'Add an overtime or expense type' })
  public async define(@Body() body: DefineClaimTypeBody): Promise<ClaimTypeView> {
    return unwrapOrThrow(
      await this.dispatcher.send<ClaimTypeView, DefineClaimType>({
        commandName: 'leave.define-claim-type',
        kind: body.kind as ClaimKind,
        code: body.code,
        name: { en: body.name.en, ar: body.name.ar ?? body.name.en },
        ...(body.approvalSteps === undefined ? {} : { approvalSteps: body.approvalSteps }),
        ...(body.attachmentRequired === undefined
          ? {}
          : { attachmentRequired: body.attachmentRequired }),
        ...(body.currency === undefined ? {} : { currency: body.currency }),
      }),
    );
  }

  @Post('claim-types/usual')
  @ApiOperation({ summary: 'Add the usual overtime and expense types not already there' })
  public async usual(): Promise<{ readonly added: number }> {
    return unwrapOrThrow(
      await this.dispatcher.send<{ readonly added: number }, AddUsualClaimTypes>({
        commandName: 'leave.add-usual-claim-types',
      }),
    );
  }

  @Patch('claim-types/:claimTypeId')
  @ApiOperation({ summary: 'Rename, re-route, require a document, or switch a type on or off' })
  public async change(
    @Param('claimTypeId', ParseUUIDPipe) claimTypeId: string,
    @Body() body: ChangeClaimTypeBody,
  ): Promise<ClaimTypeView> {
    return unwrapOrThrow(
      await this.dispatcher.send<ClaimTypeView, ChangeClaimType>({
        commandName: 'leave.change-claim-type',
        claimTypeId,
        expectedVersion: body.expectedVersion,
        ...(body.name === undefined
          ? {}
          : { name: { en: body.name.en, ar: body.name.ar ?? body.name.en } }),
        ...(body.approvalSteps === undefined ? {} : { approvalSteps: body.approvalSteps }),
        ...(body.attachmentRequired === undefined
          ? {}
          : { attachmentRequired: body.attachmentRequired }),
        ...(body.active === undefined ? {} : { active: body.active }),
      }),
    );
  }

  @Get('claims')
  @ApiOperation({ summary: 'Overtime and reimbursement claims across the company' })
  public async list(@Query('state') state?: string): Promise<readonly ClaimView[]> {
    return unwrapOrThrow(
      await this.dispatcher.ask<readonly ClaimView[], ReadClaimsRegister>({
        queryName: 'leave.claims',
        ...(state === undefined ? {} : { state: state as ClaimStateName }),
      }),
    );
  }

  @Post('claims/:claimId/decision')
  @ApiOperation({ summary: 'Decide a claim on the HR step' })
  public async decide(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: DecideBody,
  ): Promise<ClaimChanged> {
    return unwrapOrThrow(
      await this.dispatcher.send<ClaimChanged, DecideClaim<'leave.decide-claim'>>({
        commandName: 'leave.decide-claim',
        claimId,
        decision: body.decision as Decision,
        ...(body.comment === undefined ? {} : { comment: body.comment }),
        expectedVersion: body.expectedVersion,
      }),
    );
  }

  @Get('claims/:claimId/document')
  @ApiOperation({ summary: 'The document on a claim (HR)' })
  public async document(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Query('file') file?: string,
  ): Promise<StreamableFile> {
    return fileOf(
      unwrapOrThrow(
        await this.dispatcher.ask<LeaveAttachmentDownload, ReadClaimDocumentRegister>({
          queryName: 'leave.claim-document',
          claimId,
          ...(file === undefined ? {} : { attachmentId: fileId(file) }),
        }),
      ),
    );
  }
}
