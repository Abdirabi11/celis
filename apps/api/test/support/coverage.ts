// Coverage audit: which kinds of answers of every endpoint do the e2e tests see?
// `pnpm test:e2e` fails when one is missing; E2E_COVERAGE_WRITE=1 also updates
// docs/api/e2e-coverage.md.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';

const API_ROOT = join(import.meta.dirname, '..', '..');
const REPORT = join(API_ROOT, '..', '..', 'docs', 'api', 'e2e-coverage.md');

interface Operation {
  parameters?: { in: string }[];
  requestBody?: unknown;
  security?: unknown[];
  responses: Record<string, unknown>;
}
interface OpenApiFile {
  paths: Record<string, Record<string, Operation>>;
}

/** Routes left out of openapi.json on purpose. */
const HIDDEN: Record<string, Need[]> = {
  'GET /metrics': ['success', 'missing'],
  'POST /v1/webhooks/sms/{provider}': ['success', 'auth', 'missing'],
};

/** Every query value is accepted: unknown languages fall back to Somali. */
const NEVER_INVALID = new Set(['GET /v1/categories', 'GET /v1/locations']);

const NEEDS = ['success', 'validation', 'auth', 'forbidden', 'missing', 'limit'] as const;
type Need = (typeof NEEDS)[number];
const TITLES: Record<Need, string> = {
  success: '2xx',
  validation: '400',
  auth: '401',
  forbidden: '403',
  missing: '404',
  limit: '429',
};

/** Records every response of an app under test. */
export function recordResponses(app: NestFastifyApplication): void {
  const file = process.env.E2E_COVERAGE_FILE;
  if (file === undefined) return;
  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onResponse', (request, reply, done) => {
      const route = request.routeOptions.url?.replaceAll(/:(\w+)/g, '{$1}');
      if (route !== undefined) {
        appendFileSync(file, `${request.method} ${route} ${String(reply.statusCode)}\n`);
      }
      done();
    });
}

/** What an endpoint can answer, read from its OpenAPI description. */
export function needsOf(name: string, operation: Operation): Need[] {
  const { parameters = [], requestBody, security, responses } = operation;
  const has = (where: string) => parameters.some((parameter) => parameter.in === where);
  const checks = has('path') || has('query') || requestBody !== undefined;
  // On public routes the token is optional.
  const isPrivate = (security?.length ?? 0) > 0 && !PUBLIC_WITH_TOKEN.has(name);
  return NEEDS.filter(
    (need) =>
      need === 'success' ||
      (need === 'validation' && checks && !NEVER_INVALID.has(name)) ||
      (need === 'auth' && isPrivate) ||
      (need === 'forbidden' && '403' in responses) ||
      (need === 'missing' && '404' in responses) ||
      (need === 'limit' && '429' in responses),
  );
}
export const PUBLIC_WITH_TOKEN = new Set([
  'GET /v1/listings/{id}',
  'POST /v1/listings/{id}/view',
  'GET /v1/users/{id}',
  'GET /v1/users/{id}/listings',
]);

export function readOperations(): { name: string; operation: Operation }[] {
  const document = JSON.parse(readFileSync(join(API_ROOT, 'openapi.json'), 'utf8')) as OpenApiFile;
  return Object.entries(document.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({
      name: `${method.toUpperCase()} ${path}`,
      operation,
    })),
  );
}

const kindOf = (status: number): Need | undefined =>
  status >= 200 && status < 400 ? 'success' : NEEDS.find((need) => TITLES[need] === String(status));

export function checkCoverage(file: string): void {
  const seen = new Map<string, Set<Need>>();
  for (const line of new Set(readFileSync(file, 'utf8').split('\n'))) {
    const [method = '', route = '', status = ''] = line.split(' ');
    const kind = kindOf(Number(status));
    if (!kind) continue;
    const name = `${method} ${route}`;
    seen.set(name, (seen.get(name) ?? new Set()).add(kind));
  }
  const rows = [
    ...readOperations().map(({ name, operation }) => ({ name, needs: needsOf(name, operation) })),
    ...Object.entries(HIDDEN).map(([name, needs]) => ({ name, needs })),
  ].map(({ name, needs }) => ({
    name,
    needs,
    missing: needs.filter((need) => !seen.get(name)?.has(need)),
  }));

  if (process.env.E2E_COVERAGE_WRITE === '1') {
    mkdirSync(dirname(REPORT), { recursive: true });
    writeFileSync(REPORT, report(rows));
  }
  const gaps = rows.filter((row) => row.missing.length > 0);
  if (gaps.length > 0) {
    const list = gaps.map(
      ({ name, missing }) => `  ${name}: ${missing.map((need) => TITLES[need]).join(', ')}`,
    );
    throw new Error(`E2e tests never saw these answers:\n${list.join('\n')}`);
  }
  process.stdout.write(
    `E2e coverage: all ${String(rows.length)} endpoints, every kind of answer.\n`,
  );
}

function report(rows: { name: string; needs: Need[]; missing: Need[] }[]): string {
  const cells = rows.map(({ name, needs, missing }) => [
    `\`${name}\``,
    ...NEEDS.map((need) =>
      needs.includes(need) ? (missing.includes(need) ? '**no**' : 'yes') : '',
    ),
  ]);
  const table = [['Endpoint', ...NEEDS.map((need) => TITLES[need])], ...cells];
  const widths = NEEDS.map((_, i) => i + 1)
    .reduce<number[]>((all, i) => [...all, i], [0])
    .map((i) => Math.max(3, ...table.map((row) => row[i]?.length ?? 0)));
  const line = (row: string[]) =>
    `| ${row.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join(' | ')} |`;
  const [head = [], ...body] = table;
  return [
    '# E2e coverage of the API',
    '',
    'Which answers of each endpoint the e2e tests see. Written by',
    '`E2E_COVERAGE_WRITE=1 pnpm --filter @celis/api test:e2e`; do not edit. A full e2e run fails when',
    'an answer is missing. Empty: the endpoint does not give this answer.',
    '',
    line(head),
    line(widths.map((width) => '-'.repeat(width))),
    ...body.map(line),
    '',
  ].join('\n');
}
