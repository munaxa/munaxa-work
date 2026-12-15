import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Injectable,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';

import { PublicRoute } from '../tenancy/public-route.decorator.js';

import { ConnectorHelloBody, ConnectorNumbersBody, ConnectorPunchesBody } from './connector.dto.js';
import type { ConnectorCaller } from './connector-answers.js';
import { FingerprintConnectorService } from './fingerprint-connector.service.js';

/** The header the connector sends its key in. Not `Authorization`: that is Platform's to verify. */
export const CONNECTOR_KEY_HEADER = 'x-munaxa-connector-key';

type ConnectorRequest = Request & { connector?: ConnectorCaller };

/**
 * Checks the connection key before anything else runs, validation included, so a caller without
 * a key learns nothing about the body it sent. The key's company and site ride on the request.
 */
@Injectable()
export class ConnectorKeyGuard implements CanActivate {
  public constructor(
    @Inject(FingerprintConnectorService) private readonly connector: FingerprintConnectorService,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ConnectorRequest>();
    const header = request.headers[CONNECTOR_KEY_HEADER];
    const caller = await this.connector.authenticate(Array.isArray(header) ? header[0] : header);
    if (caller === undefined) throw new UnauthorizedException('Not a usable connection key.');
    request.connector = caller;
    return true;
  }
}

const callerOf = (request: ConnectorRequest): ConnectorCaller => {
  if (request.connector === undefined) throw new UnauthorizedException();
  return request.connector;
};

/**
 * What the Munaxa Attendance Connector calls (owner approved the design, 15 Dec 2026). Reachable
 * without a person's sign-in, by design: the guard above is its authentication, and everything it
 * reaches runs as that key, in that key's company.
 *
 *     POST /api/v1/connector/hello     version and counts; answers the site
 *     POST /api/v1/connector/numbers   which device numbers match an employee
 *     POST /api/v1/connector/punches   record readings, answered one by one
 */
@ApiTags('fingerprint connector')
@ApiHeader({ name: CONNECTOR_KEY_HEADER, description: 'The connection key made in Work admin.' })
@ApiUnauthorizedResponse({ description: 'No usable connection key.' })
@PublicRoute()
@UseGuards(ConnectorKeyGuard)
@Controller({ path: 'connector', version: '1' })
export class FingerprintConnectorController {
  public constructor(
    @Inject(FingerprintConnectorService) private readonly connector: FingerprintConnectorService,
  ) {}

  @Post('hello')
  @HttpCode(200)
  @ApiOperation({ summary: 'The connector says it is running (version and counts only)' })
  @ApiOkResponse({ description: '`{ site, serverTime }`' })
  public async hello(
    @Req() request: ConnectorRequest,
    @Body() body: ConnectorHelloBody,
  ): Promise<unknown> {
    const summary = Object.fromEntries(
      Object.entries(body.summary ?? {}).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number',
      ),
    );
    return this.connector.hello(callerOf(request), { version: body.version, summary });
  }

  @Post('numbers')
  @HttpCode(200)
  @ApiOperation({ summary: 'Which device user numbers match an employee (Employees check)' })
  @ApiOkResponse({ description: '`{ numbers: [{ number, matched, employeeNumber?, name? }] }`' })
  public async numbers(
    @Req() request: ConnectorRequest,
    @Body() body: ConnectorNumbersBody,
  ): Promise<unknown> {
    return { numbers: await this.connector.numbers(callerOf(request), body.numbers) };
  }

  @Post('punches')
  @HttpCode(200)
  @ApiOperation({ summary: 'Record fingerprint readings, answered one by one' })
  @ApiOkResponse({
    description:
      '`{ results: [{ ref, result, reason? }] }`; result is recorded, already, merged, unmatched or refused.',
  })
  public async punches(
    @Req() request: ConnectorRequest,
    @Body() body: ConnectorPunchesBody,
  ): Promise<unknown> {
    return { results: await this.connector.punches(callerOf(request), body.punches) };
  }
}
