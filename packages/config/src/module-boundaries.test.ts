import { join } from 'node:path';

import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';

import { moduleBoundariesRule } from '../eslint/module-boundaries.js';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const root = '/repo/apps/api/src';
const modulesDir = join(root, 'modules');
const options = [{ modulesDir }];
const at = (path: string) => join(root, path);

const tester = new RuleTester({ languageOptions: { ecmaVersion: 2024, sourceType: 'module' } });

tester.run('celis/module-boundaries', moduleBoundariesRule, {
  valid: [
    // Another module through its public index (with or without extension) or folder.
    {
      code: "import { ListingsModule } from '../listings/index.js';",
      filename: at('modules/auth/auth.module.ts'),
      options,
    },
    {
      code: "import { ListingsModule } from '../listings/index';",
      filename: at('modules/auth/auth.module.ts'),
      options,
    },
    {
      code: "import { ListingsModule } from '../listings';",
      filename: at('modules/auth/auth.module.ts'),
      options,
    },
    // Inside the same module, anything goes, including nested folders.
    {
      code: "import { x } from './auth.service.js';",
      filename: at('modules/auth/auth.module.ts'),
      options,
    },
    {
      code: "import { x } from '../auth.service.js';",
      filename: at('modules/auth/dto/login.dto.ts'),
      options,
    },
    // Code outside modules/ using a module's index.
    {
      code: "import { AuthModule } from './modules/auth/index.js';",
      filename: at('app.module.ts'),
      options,
    },
    {
      code: "export { AuthModule } from './auth/index.js';",
      filename: at('modules/index.ts'),
      options,
    },
    // Shared code and packages are not modules.
    {
      code: "import { AppError } from '../../common/errors/app-error.js';",
      filename: at('modules/auth/auth.service.ts'),
      options,
    },
    { code: "import { z } from 'zod';", filename: at('modules/auth/auth.service.ts'), options },
    {
      code: "import { ERROR_CODES } from '@celis/contracts';",
      filename: at('modules/auth/auth.service.ts'),
      options,
    },
  ],
  invalid: [
    {
      code: "import { ListingsService } from '../listings/listings.service.js';",
      filename: at('modules/auth/auth.service.ts'),
      options,
      errors: [
        {
          messageId: 'deepImport',
          data: {
            module: 'listings',
            specifier: '../listings/listings.service.js',
            suggestion: '../listings/index.js',
          },
        },
      ],
    },
    {
      code: "import { Dto } from '../../listings/dto/create.dto.js';",
      filename: at('modules/auth/dto/login.dto.ts'),
      options,
      errors: [{ messageId: 'deepImport' }],
    },
    {
      code: "import { ListingsService } from './modules/listings/listings.service.js';",
      filename: at('app.module.ts'),
      options,
      errors: [
        {
          messageId: 'deepImport',
          data: {
            module: 'listings',
            specifier: './modules/listings/listings.service.js',
            suggestion: './modules/listings/index.js',
          },
        },
      ],
    },
    {
      code: "export { x } from '../users/internal/x.js';",
      filename: at('modules/auth/index.ts'),
      options,
      errors: [{ messageId: 'deepImport' }],
    },
    {
      code: "export * from '../users/users.service.js';",
      filename: at('modules/auth/index.ts'),
      options,
      errors: [{ messageId: 'deepImport' }],
    },
    {
      code: "const m = await import('../media/media.service.js');",
      filename: at('modules/listings/listings.service.ts'),
      options,
      errors: [{ messageId: 'deepImport' }],
    },
    {
      // A nested index is still a deep import.
      code: "import { x } from '../users/dto/index.js';",
      filename: at('modules/auth/auth.service.ts'),
      options,
      errors: [{ messageId: 'deepImport' }],
    },
  ],
});
