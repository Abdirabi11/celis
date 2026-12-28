import 'reflect-metadata';

import { createApp } from './app.factory.js';
import { loadConfigOrExit } from './config/load-or-exit.js';

async function main(): Promise<void> {
  const config = loadConfigOrExit();
  const app = await createApp(config);
  await app.listen({ port: config.port, host: config.host });
}

main().catch((error: unknown) => {
  console.error('Fatal error during startup:', error);
  process.exit(1);
});
