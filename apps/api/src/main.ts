import 'reflect-metadata';

import { createApp } from './app.factory.js';
import { EnvValidationError, loadConfig } from './config/env.js';

import type { AppConfig } from './config/env.js';

async function main(): Promise<void> {
  let config: AppConfig;
  try {
    config = loadConfig(process.env);
  } catch (error) {
    if (error instanceof EnvValidationError) {
      console.error(`\n${error.message}\n\nSee apps/api/.env.example.\n`);
      process.exit(1);
    }
    throw error;
  }

  const app = await createApp(config);
  await app.listen({ port: config.port, host: config.host });
}

main().catch((error: unknown) => {
  console.error('Fatal error during startup:', error);
  process.exit(1);
});
