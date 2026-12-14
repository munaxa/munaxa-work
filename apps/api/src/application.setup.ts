import { RequestMethod, ValidationPipe, VersioningType } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import type { Environment } from '@work/config';

import { ProblemDetailsFilter } from './errors/problem-details.filter.js';
import { applyCompression } from './security/compression.js';
import { applyFileUploadBody } from './security/file-upload-body.js';
import { applyRateLimits } from './security/rate-limit.js';
import { applySecurityHeaders } from './security/security-headers.js';

/**
 * Everything that turns a Nest application into *this* application: the error contract, input
 * validation, the versioned prefix, and OpenAPI.
 *
 * It lives here rather than inline in `main.ts` so the tests can assert the real composition.
 * A test that configures the application slightly differently from production proves nothing
 * about production — and routing, prefixes and global filters are exactly where that gap hides.
 */
export const configureApplication = (
  application: INestApplication,
  environment: Environment,
): void => {
  // First, so every answer below — a 401, a 404, a 429 and a 500 included — carries the headers,
  // and a flood of anonymous calls is refused before authentication spends anything on it (M-5).
  applySecurityHeaders(application, environment);
  applyRateLimits(application, environment);
  // After the limits, so a refused call is not compressed for nothing; before every route (P-5).
  applyCompression(application);
  applyFileUploadBody(application, environment);

  application.useGlobalFilters(new ProblemDetailsFilter());
  application.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  // Health probes stay unprefixed and unversioned: an orchestrator's probe URL must not change
  // when the API version does.
  application.setGlobalPrefix(environment.API_PREFIX, {
    exclude: [
      { path: 'health', method: RequestMethod.ALL },
      { path: 'health/*splat', method: RequestMethod.ALL },
    ],
  });
  application.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  application.enableShutdownHooks();
};

/**
 * Builds the OpenAPI document for an application that `configureApplication` has already set up.
 *
 * Shared by `configureOpenApi` and by `scripts/generate-openapi.mjs`, which writes the committed
 * `docs/api/openapi.json` from the built application, so the published file and the served
 * document cannot drift apart in how they are composed.
 */
export const createOpenApiDocument = (
  application: INestApplication,
  environment: Environment,
): OpenAPIObject =>
  SwaggerModule.createDocument(
    application,
    new DocumentBuilder()
      .setTitle('Munaxa Work API')
      .setDescription('Enterprise Human Capital Management.')
      .setVersion(environment.APP_VERSION)
      .build(),
  );

/** Publishes OpenAPI at `<prefix>/docs`. Separate because a deployment may disable it. */
export const configureOpenApi = (application: INestApplication, environment: Environment): void => {
  SwaggerModule.setup(
    `${environment.API_PREFIX}/docs`,
    application,
    createOpenApiDocument(application, environment),
  );
};
