import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type {
  ChangeGradeCommand,
  DefineGradeCommand,
  ListGrades,
} from '../application/grade.use-case.js';

import { ChangeGradeBody, DefineGradeBody } from './grade.dto.js';
import { EmploymentDispatcher } from './employment-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * The company's staff grades (owner, 28 Dec 2026): A, B, C, or its own names. A label on a person,
 * kept here and given to an employment as its `employmentClassCode`.
 */
@ApiTags('employment')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@Controller({ path: 'employment-grades', version: '1' })
export class GradesController {
  public constructor(private readonly dispatcher: EmploymentDispatcher) {}

  @Get()
  @ApiOperation({ summary: "The company's staff grades, in order, retired ones included" })
  @ApiOkResponse({ description: 'Every grade, with whether it can still be given.' })
  public async list(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ListGrades>({ queryName: 'employment.list-grades' }),
    );
  }

  @Post()
  @ApiOperation({ summary: 'Add a grade at the end of the list' })
  @ApiCreatedResponse({ description: 'The grade and the code employments carry.' })
  @ApiConflictResponse({ description: 'A grade with that name already exists.' })
  public async define(@Body() body: DefineGradeBody): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, DefineGradeCommand>({
        commandName: 'employment.define-grade',
        name: { en: body.name.en, ...(body.name.ar === undefined ? {} : { ar: body.name.ar }) },
      }),
    );
  }

  @Patch(':gradeId')
  @ApiOperation({ summary: 'Rename a grade, or retire it or bring it back' })
  @ApiConflictResponse({
    description: 'The grade changed since it was read, or the name is taken.',
  })
  public async change(
    @Param('gradeId', ParseUUIDPipe) gradeId: string,
    @Body() body: ChangeGradeBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, ChangeGradeCommand>({
        commandName: 'employment.change-grade',
        gradeId,
        expectedVersion: body.expectedVersion,
        ...(body.name === undefined
          ? {}
          : {
              name: {
                en: body.name.en,
                ...(body.name.ar === undefined ? {} : { ar: body.name.ar }),
              },
            }),
        ...(body.active === undefined ? {} : { active: body.active }),
      }),
    );
  }
}
