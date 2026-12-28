import type { Prisma } from '../../generated/prisma/client.js';

/** A Prisma Client or an interactive-transaction client. */
export type Db = Prisma.TransactionClient;
