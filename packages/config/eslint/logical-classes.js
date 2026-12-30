/**
 * Tailwind utilities for one physical side, and what to write instead.
 * @type {[RegExp, string][]}
 */
const PHYSICAL = [
  // To centre something: `start-1/2` would need another translation in Arabic.
  [/^(left|right)-1\/2$/, 'inset-x-0 mx-auto'],
  [/^(m|p|scroll-m|scroll-p)l(?=-)/, '$1s'],
  [/^(m|p|scroll-m|scroll-p)r(?=-)/, '$1e'],
  [/^left(?=-)/, 'start'],
  [/^right(?=-)/, 'end'],
  [/^(border|rounded)-l(?=-|$)/, '$1-s'],
  [/^(border|rounded)-r(?=-|$)/, '$1-e'],
  [/^rounded-tl(?=-|$)/, 'rounded-ss'],
  [/^rounded-tr(?=-|$)/, 'rounded-se'],
  [/^rounded-bl(?=-|$)/, 'rounded-es'],
  [/^rounded-br(?=-|$)/, 'rounded-ee'],
  [/^(text|float|clear)-left$/, '$1-start'],
  [/^(text|float|clear)-right$/, '$1-end'],
];

/**
 * The logical form of a class, or null when it is fine already.
 * @param {string} className
 */
export function logicalClass(className) {
  // Variants (`md:hover:`), the minus of negative values and `!` stay as they are.
  const [, before = '', utility = ''] = /^((?:.*:)?!?-?)(.*)$/.exec(className) ?? [];
  for (const [pattern, replacement] of PHYSICAL) {
    if (pattern.test(utility)) {
      return before + utility.replace(pattern, replacement);
    }
  }
  return null;
}

/**
 * `celis/logical-classes`: Arabic is written from right to left, so class names say "start" and
 * "end", never "left" and "right" (blueprint §1.5). Looks at every string in the file.
 *
 * @type {import('eslint').Rule.RuleModule}
 */
export const logicalClassesRule = {
  meta: {
    type: 'problem',
    docs: { description: 'Forbid Tailwind utilities for a physical side' },
    schema: [],
    messages: { physical: "'{{found}}' does not turn around in Arabic. Use '{{instead}}'." },
  },
  create(context) {
    /**
     * @param {import('eslint').Rule.Node} node
     * @param {string} text
     */
    function check(node, text) {
      for (const found of text.split(/\s+/)) {
        const instead = logicalClass(found);
        if (instead) context.report({ node, messageId: 'physical', data: { found, instead } });
      }
    }
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.raw);
      },
    };
  },
};
