/**
 * Creates the one Prisma client of an app (API or worker). Prisma 7 talks to PostgreSQL through the `pg`
 * driver adapter, which owns the connection pool.
 */
import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from './generated/prisma/client.js';

export type DatabaseClient = PrismaClient;

export interface DatabaseClientOptions {
  /** PostgreSQL connection URL, from the app's config module. */
  url: string;
  /** Most connections the pool keeps open. */
  poolMax?: number;
  /** Milliseconds to wait for a free connection before failing. */
  connectionTimeoutMs?: number;
  /** Milliseconds an unused connection stays open. */
  idleTimeoutMs?: number;
  /** Milliseconds one SQL statement may run before PostgreSQL cancels it. */
  statementTimeoutMs?: number;
}

export function createDatabaseClient({
  url,
  poolMax = 10,
  connectionTimeoutMs = 5_000,
  idleTimeoutMs = 30_000,
  statementTimeoutMs = 30_000,
}: DatabaseClientOptions): DatabaseClient {
  const adapter = new PrismaPg({
    connectionString: url,
    max: poolMax,
    connectionTimeoutMillis: connectionTimeoutMs,
    idleTimeoutMillis: idleTimeoutMs,
    statement_timeout: statementTimeoutMs,
  });
  return new PrismaClient({ adapter });
}
