/** React Native style properties of one physical side, and what to write instead. */
const PROPERTIES = new Map([
  ['marginLeft', 'marginStart'],
  ['marginRight', 'marginEnd'],
  ['paddingLeft', 'paddingStart'],
  ['paddingRight', 'paddingEnd'],
  ['borderLeftWidth', 'borderStartWidth'],
  ['borderRightWidth', 'borderEndWidth'],
  ['borderLeftColor', 'borderStartColor'],
  ['borderRightColor', 'borderEndColor'],
  ['borderTopLeftRadius', 'borderTopStartRadius'],
  ['borderTopRightRadius', 'borderTopEndRadius'],
  ['borderBottomLeftRadius', 'borderBottomStartRadius'],
  ['borderBottomRightRadius', 'borderBottomEndRadius'],
]);
/** Ordinary words, so they only count inside styles: `hitSlop` and insets have them too. */
const POSITIONS = new Map([
  ['left', 'start'],
  ['right', 'end'],
]);
const ALIGNMENTS = new Set(['textAlign', 'float', 'clear']);

/** @param {any} node An ESTree or JSX node; ESLint's types do not know JSX. */
function isStyle(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === 'JSXAttribute') return /style$/i.test(String(parent.name.name));
    if (parent.type === 'CallExpression') {
      const { callee } = parent;
      return callee.type === 'MemberExpression' && callee.object.name === 'StyleSheet';
    }
  }
  return false;
}

/**
 * `celis-native/logical-styles`: Arabic is written from right to left, so styles say "start" and
 * "end", never "left" and "right" (blueprint §1.5). The mobile twin of `logical-classes`.
 *
 * @type {import('eslint').Rule.RuleModule}
 */
export const logicalStylesRule = {
  meta: {
    type: 'problem',
    docs: { description: 'Forbid React Native styles for a physical side' },
    schema: [],
    messages: { physical: "'{{found}}' is for one side only. Use '{{instead}}' (Arabic)." },
  },
  create(context) {
    return {
      Property(node) {
        // `const { left } = insets` reads a value; it is not a style.
        if (node.parent.type !== 'ObjectExpression' || node.computed) return;
        const { key, value } = node;
        const name = key.type === 'Identifier' ? key.name : key.type === 'Literal' ? key.value : '';
        if (typeof name !== 'string') return;

        const instead = PROPERTIES.get(name) ?? (isStyle(node) ? POSITIONS.get(name) : undefined);
        if (instead) {
          context.report({ node: key, messageId: 'physical', data: { found: name, instead } });
        }
        if (ALIGNMENTS.has(name) && value.type === 'Literal') {
          const side = POSITIONS.get(String(value.value));
          if (side) {
            const data = { found: `${name}: ${String(value.value)}`, instead: `${name}: ${side}` };
            context.report({ node: value, messageId: 'physical', data });
          }
        }
      },
    };
  },
};
