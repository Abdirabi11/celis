import { EnvValidationError, loadConfig } from './env.js';

import type { AppConfig } from './env.js';

/** For process entry points: prints every configuration problem and exits instead of throwing. */
export function loadConfigOrExit(): AppConfig {
  try {
    return loadConfig(process.env);
  } catch (error) {
    if (!(error instanceof EnvValidationError)) throw error;
    console.error(`\n${error.message}\n\nSee apps/api/.env.example.\n`);
    process.exit(1);
  }
}
