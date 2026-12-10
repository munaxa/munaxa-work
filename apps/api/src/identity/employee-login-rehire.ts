import {
  ConflictException,
  Controller,
  HttpCode,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  IdentityDispatcher,
  unwrapOrThrow,
  type LoginMoved,
  type MoveLoginToJob,
} from '@work/identity';

import { recordLogin } from './employee-logins.accounts.js';
import { forbidden } from './employee-logins.refusals.js';

/**
 * Rehire (owner pick 10 Dec 2026): somebody who left comes back on a new job, and the login they
 * had moves to it, so they sign in as before and see the new job. Work checks what Identity
 * cannot know: both jobs are the same person's, the old one has ended, the new one has not. Then
 * Identity moves the link in one transaction and decides who may (`identity.employment-link.manage`,
 * never the caller's own login, never onto a job someone else holds).
 *
 *     POST /api/v1/identity/employments/:employmentId/login/move-from/:fromEmploymentId
 */

interface JobFacts {
  readonly personId?: unknown;
  readonly status?: unknown;
}

const notRehire = (message: string): ConflictException =>
  new ConflictException({ message, code: 'work.rehire_not_possible' });

@Injectable()
export class EmployeeLoginRehireService {
  private readonly logger = new Logger('EmployeeLogins');

  public constructor(@Inject(IdentityDispatcher) private readonly dispatcher: IdentityDispatcher) {}

  public async move(toEmploymentId: string, fromEmploymentId: string): Promise<LoginMoved> {
    const [from, to] = await Promise.all([this.job(fromEmploymentId), this.job(toEmploymentId)]);
    if (typeof from.personId !== 'string' || from.personId !== to.personId) {
      throw notRehire('Both jobs must belong to the same person.');
    }
    if (from.status !== 'ended') throw notRehire('The old job has not ended.');
    if (to.status === 'ended') throw notRehire('The new job has already ended.');
    const moved = unwrapOrThrow(
      await this.dispatcher.send<LoginMoved, MoveLoginToJob>({
        commandName: 'identity.move-login-to-job',
        fromEmploymentId,
        toEmploymentId,
      }),
    );
    recordLogin(this.logger, 'rehire', toEmploymentId, 'moved');
    return moved;
  }

  private async job(employmentId: string): Promise<JobFacts> {
    const found = await this.dispatcher.ask<
      { readonly employment?: JobFacts },
      { readonly queryName: string; readonly employmentId: string }
    >({ queryName: 'employment.read-employment', employmentId });
    if (found.ok && found.value.employment !== undefined) return found.value.employment;
    if (!found.ok && found.error.kind === 'forbidden') throw forbidden(found.error.permission);
    throw new NotFoundException({
      message: 'No such employment.',
      code: 'work.employment_not_found',
    });
  }
}

@ApiTags('identity')
@ApiForbiddenResponse({ description: 'Requires `identity.employment-link.manage`.' })
@Controller({ path: 'identity', version: '1' })
export class EmployeeLoginRehireController {
  public constructor(
    @Inject(EmployeeLoginRehireService) private readonly rehire: EmployeeLoginRehireService,
  ) {}

  @Post('employments/:employmentId/login/move-from/:fromEmploymentId')
  @HttpCode(200)
  @ApiOperation({
    summary:
      "Rehire: move the login of the person's ended job to their new job (owner pick 10 Dec 2026)",
  })
  @ApiOkResponse({ description: '`{ membershipId, linkId, membershipStatus }`' })
  public async move(
    @Param('employmentId', ParseUUIDPipe) employmentId: string,
    @Param('fromEmploymentId', ParseUUIDPipe) fromEmploymentId: string,
  ): Promise<LoginMoved> {
    return this.rehire.move(employmentId, fromEmploymentId);
  }
}
