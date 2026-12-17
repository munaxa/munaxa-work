import { Controller, Get } from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { ListSetupChanges } from '../application/setup-change.js';

import { CompensationDispatcher } from './compensation-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * Changes to pay setup (review L-1, 17 Dec 2026): each change to a pay item or pay plan, with the
 * values before and after, who and when. Read with `compensation.read`; there is no write route,
 * the rows come from the "Change" routes on components and plans.
 */
@ApiTags('compensation')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@Controller({ path: 'compensation/setup-changes', version: '1' })
export class CompensationSetupChangeController {
  public constructor(private readonly dispatcher: CompensationDispatcher) {}

  @Get()
  @ApiOperation({ summary: 'The latest changes to pay items and pay plans, newest first' })
  @ApiOkResponse({ description: 'Up to 100 changes, each with the values before and after.' })
  public async list(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ListSetupChanges>({
        queryName: 'compensation.setup-changes',
      }),
    );
  }
}
