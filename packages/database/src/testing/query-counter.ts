/**
 * A database client that counts the SQL statements it sends, for tests that check a read does not grow with
 * the size of its answer (no N+1 queries, kyp/backend/testing.md).
 */
import { PrismaPg } from '@prisma/adapter-pg';

import type { DatabaseClient } from '../client.js';
import { PrismaClient } from '../generated/prisma/client.js';

export interface QueryCountingClient {
  readonly client: DatabaseClient;
  /** The statements sent since the last `reset`. */
  count(): number;
  reset(): void;
}

export function createQueryCountingClient(url: string): QueryCountingClient {
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url, max: 2 }),
    log: [{ emit: 'event', level: 'query' }],
  });
  let statements = 0;
  client.$on('query', () => {
    statements += 1;
  });
  return {
    client,
    count: () => statements,
    reset: () => {
      statements = 0;
    },
  };
}
