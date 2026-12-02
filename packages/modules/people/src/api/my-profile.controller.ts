import { Controller, Get } from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { ReadMyProfile } from '../application/my-profile.query.js';

import { PeopleDispatcher } from './people-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * The Work app's "My profile": a person's own record, read only.
 *
 * **No route here accepts a person.** Whose record it is comes from the authenticated membership,
 * resolved on the server to its primary employment's person. A sign-in with no linked employment
 * reads `linked: false` and nothing else.
 *
 * Gated by `people.read-own`, which the employee role holds instead of the register's reads.
 * Identifiers, sensitive fields, tags and notes are never part of it.
 */
@ApiTags('self-service')
@ApiForbiddenResponse({ description: 'The caller lacks people.read-own.' })
@Controller({ path: 'me/profile', version: '1' })
export class MyProfileController {
  public constructor(private readonly dispatcher: PeopleDispatcher) {}

  @Get()
  @ApiOperation({ summary: 'My name, contact details, addresses, emergency contacts and history' })
  @ApiOkResponse({ description: 'Only what is in force today. No identifier and no internal id.' })
  public async read(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMyProfile>({ queryName: 'people.my-profile' }),
    );
  }
}
