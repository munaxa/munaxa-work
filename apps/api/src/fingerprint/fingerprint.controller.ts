import { Body, Controller, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { PublicRoute } from '../tenancy/public-route.decorator.js';

import { ConnectorHelloBody, ConnectorNumbersBody, ConnectorPunchesBody } from './connector.dto.js';
import {
  callerOf,
  CONNECTOR_KEY_HEADER,
  ConnectorKeyGuard,
  type ConnectorRequest,
} from './connector-key-guard.js';
import { FingerprintConnectorService } from './fingerprint-connector.service.js';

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
      '`{ results: [{ ref, result, reason? }] }`; result is recorded, already, merged, unmatched, ignored or refused.',
  })
  public async punches(
    @Req() request: ConnectorRequest,
    @Body() body: ConnectorPunchesBody,
  ): Promise<unknown> {
    return { results: await this.connector.punches(callerOf(request), body.punches) };
  }
}
