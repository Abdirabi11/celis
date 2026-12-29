// Writes src/generated from apps/api/openapi.json.
//   node scripts/generate.mjs           write
//   node scripts/generate.mjs --check   fail when the files are out of date
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import openapiTS, { astToString } from 'openapi-typescript';
import { format, resolveConfig } from 'prettier';

const ROOT = join(import.meta.dirname, '..');
const SOURCE = join(ROOT, '..', '..', 'apps', 'api', 'openapi.json');
const OUTPUT = join(ROOT, 'src', 'generated');
const NOTE =
  '// Generated from apps/api/openapi.json by `pnpm --filter @celis/api-client generate`.\n';

const document = JSON.parse(readFileSync(SOURCE, 'utf8'));
const idempotent = [];
for (const [path, methods] of Object.entries(document.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    const parameters = operation.parameters ?? [];
    if (parameters.some(({ name }) => name === 'Idempotency-Key')) {
      idempotent.push(`${method.toUpperCase()} ${path}`);
    }
    // The client sets the headers itself.
    operation.parameters = parameters.filter((parameter) => parameter.in !== 'header');
  }
}

const files = {
  'schema.ts': astToString(await openapiTS(document, { defaultNonNullable: false })),
  'operations.ts': `/** POST routes that take an Idempotency-Key. */
export const IDEMPOTENT_OPERATIONS: ReadonlySet<string> = new Set(${JSON.stringify(idempotent)});
`,
};

const check = process.argv.includes('--check');
const prettier = (await resolveConfig(join(ROOT, 'package.json'))) ?? {};
mkdirSync(OUTPUT, { recursive: true });
for (const [name, code] of Object.entries(files)) {
  const file = join(OUTPUT, name);
  const text = await format(`${NOTE}${code}`, { ...prettier, parser: 'typescript' });
  if (!check) writeFileSync(file, text);
  else if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
    console.error(`${name} is out of date: run \`pnpm --filter @celis/api-client generate\``);
    process.exitCode = 1;
  }
}
