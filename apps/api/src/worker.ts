import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';

import { loadConfigOrExit } from './config/load-or-exit.js';
import { WorkerModule } from './worker.module.js';

/** Entry point of the background worker. Runs without the API: `pnpm start:worker`. */
async function main(): Promise<void> {
  const config = loadConfigOrExit();
  const app = await NestFactory.createApplicationContext(
    WorkerModule.forRoot(config),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options bag as a class; a literal is the documented usage
    { bufferLogs: true },
  );
  app.useLogger(app.get(Logger));
  // On SIGTERM, BullMQ finishes the running jobs before the process exits.
  app.enableShutdownHooks();
  app.get(Logger).log('Worker started', 'Worker');
}

main().catch((error: unknown) => {
  console.error('Fatal error during worker startup:', error);
  process.exit(1);
});
