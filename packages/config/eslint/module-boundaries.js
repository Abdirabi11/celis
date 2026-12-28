import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

const PUBLIC_ENTRY = new Set(['index', 'index.js', 'index.ts']);

/**
 * Where a path sits relative to the modules directory.
 * @param {string} modulesDir
 * @param {string} path
 * @returns {{ module: string, rest: string[] } | null}
 */
function locate(modulesDir, path) {
  const rel = relative(modulesDir, path);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return null;
  const [module, ...rest] = rel.split(sep);
  return module ? { module, rest } : null;
}

/**
 * `celis/module-boundaries`: code outside a feature module may import it only
 * through its public `index` (e.g. `../listings/index.js`), never a deep file
 * such as `../listings/listings.service.js`. Files inside a module import their
 * own files freely. Only relative specifiers are checked (the API uses no path
 * aliases).
 *
 * Option: `{ modulesDir: string }`, the absolute path of the modules directory.
 *
 * @type {import('eslint').Rule.RuleModule}
 */
export const moduleBoundariesRule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Import feature modules only through their public index, never their internals',
    },
    schema: [
      {
        type: 'object',
        properties: { modulesDir: { type: 'string' } },
        required: ['modulesDir'],
        additionalProperties: false,
      },
    ],
    messages: {
      deepImport:
        "Module boundary: import '{{module}}' through its public index ('{{suggestion}}'), not '{{specifier}}'.",
    },
  },
  create(context) {
    const { modulesDir } = /** @type {{ modulesDir: string }} */ (context.options[0]);
    const from = locate(modulesDir, context.filename);

    /** @param {import('eslint').Rule.Node & { source?: unknown }} node */
    function check(node) {
      const source = /** @type {{ type?: string, value?: unknown } | null | undefined} */ (
        node.source
      );
      if (!source || source.type !== 'Literal' || typeof source.value !== 'string') return;
      const specifier = source.value;
      if (!specifier.startsWith('.')) return;
      const target = locate(modulesDir, resolve(dirname(context.filename), specifier));
      if (!target || target.module === from?.module) return;
      const [first, ...more] = target.rest;
      if (first === undefined || (more.length === 0 && PUBLIC_ENTRY.has(first))) return;
      const toIndex = relative(
        dirname(context.filename),
        resolve(modulesDir, target.module, 'index.js'),
      );
      context.report({
        node: /** @type {import('eslint').Rule.Node} */ (source),
        messageId: 'deepImport',
        data: {
          module: target.module,
          specifier,
          suggestion: toIndex.startsWith('.') ? toIndex : `./${toIndex}`,
        },
      });
    }

    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
};

/** ESLint plugin exposing Celis-specific rules. */
export const celisPlugin = {
  meta: { name: 'celis' },
  rules: { 'module-boundaries': moduleBoundariesRule },
};

/**
 * Config block enabling `celis/module-boundaries` for a workspace.
 *
 * @param {{ modulesDir: string, files?: string[] }} options
 * @returns {import('eslint').Linter.Config}
 */
export function moduleBoundaries({ modulesDir, files = ['**/*.ts'] }) {
  return {
    files,
    plugins: { celis: celisPlugin },
    rules: { 'celis/module-boundaries': ['error', { modulesDir }] },
  };
}
