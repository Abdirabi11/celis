import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { z } from 'zod';

import {
  API_VERSION,
  DEVICE_ID_HEADER,
  ErrorResponseSchema,
  REQUEST_ID_HEADER,
} from '@celis/contracts';

import type { INestApplication } from '@nestjs/common';
import type { OpenAPIObject } from '@nestjs/swagger';

export const DOCS_PATH = 'docs';

/** Builds the OpenAPI 3 document from the Nest routes and the shared Zod schemas. */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Celis API')
    .setDescription(
      [
        'REST API for Celis, a second-hand classifieds marketplace for Somalia.',
        '',
        `Versioned routes live under \`/${API_VERSION}\`; health probes under \`/health\`.`,
        'Every error response has the shape `{ error: { code, message, details?, requestId } }`',
        '(see the `ErrorResponse` schema); clients branch on `code`.',
      ].join('\n'),
    )
    .setVersion(API_VERSION)
    .addBearerAuth()
    .addGlobalParameters(
      {
        name: DEVICE_ID_HEADER,
        in: 'header',
        required: false,
        description: 'Client device UUID, generated once per install / browser profile.',
        schema: { type: 'string', format: 'uuid' },
      },
      {
        name: REQUEST_ID_HEADER,
        in: 'header',
        required: false,
        description: 'Optional caller request ID (8–128 of A-Z a-z 0-9 . _ : -); echoed back.',
        schema: { type: 'string' },
      },
    )
    .build();

  // Zod 4 schemas implement Standard JSON Schema, so `standardSchema` in
  // @ApiResponse/@Body is converted natively; schemas with `.meta({ id })`
  // become named components.
  const document = SwaggerModule.createDocument(app, config);

  // The shared error envelope, referenced by every route's error responses.
  const errorSchema = z.toJSONSchema(ErrorResponseSchema, { target: 'openapi-3.0' });
  type ComponentSchemas = NonNullable<NonNullable<OpenAPIObject['components']>['schemas']>;
  const definitions = (errorSchema.definitions ?? {}) as ComponentSchemas;
  document.components ??= {};
  document.components.schemas = { ...document.components.schemas, ...definitions };
  return document;
}

/** Serves Swagger UI at /docs and the JSON at /docs/json. Never called in production. */
export function setupOpenApi(app: INestApplication): void {
  SwaggerModule.setup(DOCS_PATH, app, () => buildOpenApiDocument(app), {
    jsonDocumentUrl: `${DOCS_PATH}/json`,
    yamlDocumentUrl: `${DOCS_PATH}/yaml`,
  });
}
