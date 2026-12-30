import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';

import { logicalClassesRule } from '../eslint/logical-classes.js';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({ languageOptions: { ecmaVersion: 2024, sourceType: 'module' } });
const wrong = (className: string, instead: string) => ({
  code: `const c = 'flex ${className} gap-2';`,
  errors: [{ messageId: 'physical', data: { found: className, instead } }],
});

tester.run('celis-ui/logical-classes', logicalClassesRule, {
  valid: [
    "const c = 'ms-2 pe-4 start-0 end-0 border-s rounded-ss-md text-start -me-1';",
    // Words and other utilities that only look similar.
    "const t = 'Turn left or right.';",
    "const c = 'plain primary-soft border-line rounded-lg text-lg pl mr';",
    "const key = 'ArrowLeft';",
  ],
  invalid: [
    wrong('ml-2', 'ms-2'),
    wrong('-mr-1', '-me-1'),
    wrong('md:hover:pl-[3px]', 'md:hover:ps-[3px]'),
    wrong('left-0', 'start-0'),
    wrong('!right-1/3', '!end-1/3'),
    wrong('left-1/2', 'inset-x-0 mx-auto'),
    wrong('border-l', 'border-s'),
    wrong('rounded-r-md', 'rounded-e-md'),
    wrong('rounded-tl', 'rounded-ss'),
    wrong('text-right', 'text-end'),
    wrong('scroll-ml-4', 'scroll-ms-4'),
    { code: 'const c = `flex ${x} pr-2`;', errors: [{ messageId: 'physical' }] },
  ],
});
