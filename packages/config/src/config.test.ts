import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import { node } from '../eslint/node.js';
import prettierConfig from '../prettier.config.js';
import { baseConfig } from '../vitest.base.js';

const readJson = (relative: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8'));

describe('@celis/config', () => {
  it('keeps the base tsconfig strict', () => {
    const tsconfig = readJson('../tsconfig.base.json') as {
      compilerOptions: Record<string, unknown>;
    };
    expect(tsconfig.compilerOptions).toMatchObject({
      strict: true,
      noUncheckedIndexedAccess: true,
      exactOptionalPropertyTypes: false,
    });
  });

  it('builds a node ESLint config that forbids floating promises in .ts files', async () => {
    const packageRoot = fileURLToPath(new URL('..', import.meta.url));
    const eslint = new ESLint({
      cwd: packageRoot,
      overrideConfigFile: true,
      overrideConfig: node({ tsconfigRootDir: packageRoot }),
    });
    const config = (await eslint.calculateConfigForFile('src/example.ts')) as {
      rules: Record<string, unknown[]>;
    };
    expect(config.rules['@typescript-eslint/no-floating-promises']?.[0]).toBe(2);
    expect(config.rules['@typescript-eslint/no-explicit-any']?.[0]).toBe(2);
    expect(config.rules['import-x/order']?.[0]).toBe(2);
    // Loading the full plugin set takes a few seconds when the whole repo tests in parallel.
  }, 30_000);

  it('exports prettier and vitest presets', () => {
    expect(prettierConfig.singleQuote).toBe(true);
    expect(baseConfig.test?.environment).toBe('node');
  });
});
