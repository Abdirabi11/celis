import { writeFileSync } from 'node:fs';

import { tailwindTheme } from './tailwind.js';

writeFileSync(new URL('./tailwind.css', import.meta.url), tailwindTheme());
