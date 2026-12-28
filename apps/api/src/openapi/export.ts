// Writes apps/api/openapi.json (input for client generation) without connecting
// to any service. Run with `pnpm --filter @celis/api openapi:export`.
import 'reflect-metadata';

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { generateOpenApiDocument, serializeOpenApiDocument } from './generate.js';

// dist/openapi → package root.
export const OPENAPI_OUTPUT = join(import.meta.dirname, '..', '..', 'openapi.json');

async function main(): Promise<void> {
  const document = await generateOpenApiDocument();
  writeFileSync(OPENAPI_OUTPUT, serializeOpenApiDocument(document));
  process.stdout.write(`OpenAPI document written to ${OPENAPI_OUTPUT}\n`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
