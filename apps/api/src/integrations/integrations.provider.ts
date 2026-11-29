import type { Provider } from '@nestjs/common';
import type { Environment } from '@work/config';
import type { UnitOfWork } from '@work/kernel';
import { PinoLogger } from 'nestjs-pino';

import { ENVIRONMENT } from '../configuration/environment.provider.js';
import { UNIT_OF_WORK } from '../persistence/database.module.js';
import { integrationsFor, type Integrations } from './integrations.js';

export const INTEGRATIONS = Symbol('INTEGRATIONS');

/**
 * Builds the deployment's integrations once, and says at startup which were chosen, so "were
 * emails switched on in Testing?" is answered by the first log lines rather than by a guess.
 */
export const integrationsProvider: Provider = {
  provide: INTEGRATIONS,
  inject: [ENVIRONMENT, UNIT_OF_WORK, PinoLogger],
  useFactory: (
    environment: Environment,
    unitOfWork: UnitOfWork,
    logger: PinoLogger,
  ): Integrations => {
    const integrations = integrationsFor(environment, unitOfWork, {
      info: (fields, message) => {
        logger.logger.info(fields, message);
      },
      warn: (fields, message) => {
        logger.logger.warn(fields, message);
      },
    });
    logger.logger.info({ integrations: integrations.description }, 'integrations selected');
    return integrations;
  },
};
