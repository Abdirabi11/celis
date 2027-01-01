import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';

import { logicalStylesRule } from '../eslint/logical-styles.js';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});
const wrong = (code: string, found: string, instead: string) => ({
  code,
  errors: [{ messageId: 'physical', data: { found, instead } }],
});

tester.run('celis-native/logical-styles', logicalStylesRule, {
  valid: [
    'StyleSheet.create({ a: { marginStart: 8, paddingEnd: 4, start: 0, borderTopStartRadius: 6 } })',
    "const s = { textAlign: 'start' }; const t = { textAlign: 'center' };",
    // Not styles.
    'const { left, marginLeft } = insets;',
    'const x = <Pressable hitSlop={{ left: 8, right: 8 }} />;',
    "const key = 'marginLeft';",
  ],
  invalid: [
    wrong('const s = { marginLeft: 8 };', 'marginLeft', 'marginStart'),
    wrong("const s = { 'paddingRight': 8 };", 'paddingRight', 'paddingEnd'),
    wrong('StyleSheet.create({ a: { left: 0 } })', 'left', 'start'),
    wrong('const x = <View style={[base, { right: 0 }]} />;', 'right', 'end'),
    wrong('const x = <L contentContainerStyle={{ left: 0 }} />;', 'left', 'start'),
    wrong('const s = { borderTopLeftRadius: 1 };', 'borderTopLeftRadius', 'borderTopStartRadius'),
    wrong("const s = { textAlign: 'right' };", 'textAlign: right', 'textAlign: end'),
  ],
});
