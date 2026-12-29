import { node } from '@celis/config/eslint/node';

export default [
  { ignores: ['src/generated/**'] },
  ...node({ tsconfigRootDir: import.meta.dirname }),
];
