import type { IncomingMessage } from 'node:http';

import {
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  type StreamableFile,
} from '@nestjs/common';
import {
  ApiConsumes,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type {
  CompanyLogoFile,
  MayChangeCompanyLogo,
  ReadCompanyLogo,
  ReadMyCompanyLogo,
  RemoveCompanyLogo,
  UploadCompanyLogo,
} from '../application/company-logo.use-case.js';
import type {
  ReadMyPayslipDocument,
  ReadPayslipDocument,
} from '../application/payslip-document.js';
import { LOGO_MEDIA_TYPES } from '../domain/company-logo.js';

import { PayrollDispatcher } from './payroll-dispatcher.js';
import { asImage, logoBytesOf } from './logo-upload.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * The payslip as a formal document (owner, 8 Dec 2026), and the company logo printed on it.
 *
 * Payroll's own routes need `payroll.read-result` to read a document, `payroll.read` to see the
 * logo and `payroll.manage` to change it. The employee's own routes, under `me/payroll`, need
 * `payroll.read-own` and take no employment: whose payslip it is comes from the session.
 */
@ApiTags('payroll')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@Controller({ path: 'payroll', version: '1' })
export class PayslipDocumentController {
  public constructor(private readonly dispatcher: PayrollDispatcher) {}

  @Get('results/:payrollResultId/document')
  @ApiOperation({ summary: 'A payslip with the employee details and line names for printing' })
  public async document(
    @Param('payrollResultId', ParseUUIDPipe) payrollResultId: string,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadPayslipDocument>({
        queryName: 'payroll.payslip-document',
        payrollResultId,
      }),
    );
  }

  @Get('company-logo')
  @ApiOperation({ summary: 'The company logo printed on payslips, as an image' })
  @ApiOkResponse({ description: 'image/png or image/jpeg. 404 when none is set.' })
  public async logo(): Promise<StreamableFile> {
    return asImage(
      unwrapOrThrow(
        await this.dispatcher.ask<CompanyLogoFile, ReadCompanyLogo>({
          queryName: 'payroll.company-logo',
        }),
      ),
    );
  }

  @Post('company-logo')
  @ApiOperation({ summary: 'Set the company logo (PNG or JPEG, at most 512 KB)' })
  @ApiConsumes(...LOGO_MEDIA_TYPES)
  public async upload(
    @Req() request: IncomingMessage,
    @Headers('content-type') mediaType: string | undefined,
  ): Promise<unknown> {
    // Refuse before reading the body: only those who may change the logo take an upload slot.
    unwrapOrThrow(
      await this.dispatcher.ask<unknown, MayChangeCompanyLogo>({
        queryName: 'payroll.may-change-company-logo',
      }),
    );
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, UploadCompanyLogo>({
        commandName: 'payroll.upload-company-logo',
        mediaType: mediaType ?? '',
        content: await logoBytesOf(request),
      }),
    );
  }

  @Delete('company-logo')
  @ApiOperation({ summary: 'Remove the company logo' })
  public async remove(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, RemoveCompanyLogo>({
        commandName: 'payroll.remove-company-logo',
      }),
    );
  }
}

@ApiTags('self-service')
@ApiForbiddenResponse({ description: 'The caller lacks payroll.read-own.' })
@ApiNotFoundResponse({ description: 'No such finalized payslip among the caller’s own.' })
@Controller({ path: 'me/payroll', version: '1' })
export class MyPayslipDocumentController {
  public constructor(private readonly dispatcher: PayrollDispatcher) {}

  @Get('payslips/:payrollResultId/document')
  @ApiOperation({ summary: 'One of my payslips, with my details, for printing or saving' })
  public async document(
    @Param('payrollResultId', ParseUUIDPipe) payrollResultId: string,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMyPayslipDocument>({
        queryName: 'payroll.my-payslip-document',
        payrollResultId,
      }),
    );
  }

  @Get('company-logo')
  @ApiOperation({ summary: 'The company logo printed on my payslips, as an image' })
  @ApiOkResponse({ description: 'image/png or image/jpeg. 404 when none is set.' })
  public async logo(): Promise<StreamableFile> {
    return asImage(
      unwrapOrThrow(
        await this.dispatcher.ask<CompanyLogoFile, ReadMyCompanyLogo>({
          queryName: 'payroll.my-company-logo',
        }),
      ),
    );
  }
}
