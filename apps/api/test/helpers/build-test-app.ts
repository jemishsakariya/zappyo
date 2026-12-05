/**
 * Build the real app for a test, with a test config and a logger whose lines the test can read.
 * Requests go through `app.inject()`, so no network port is opened (kyp/backend/testing.md section 2).
 */
import { Writable } from 'node:stream';

import { createDatabaseClient, type DatabaseClient } from '@zappyo/database';
import { z } from 'zod';

import { buildApp } from '../../src/app.js';
import type { ZappyoApp } from '../../src/common/http/app-types.js';
import { createLogger } from '../../src/common/logger/logger.js';
import { parseConfig } from '../../src/config/config.js';

const LogLineSchema = z.record(z.string(), z.unknown());
export type LogLine = z.infer<typeof LogLineSchema>;

/**
 * Unit tests that never touch the database use a client for an address nobody listens on. Prisma
 * connects only on the first query, so building the app costs nothing.
 */
const UNUSED_DATABASE_URL = 'postgresql://unused:unused@127.0.0.1:1/unused';

export interface TestAppOptions {
  /** Environment values on top of the test defaults. */
  environment?: Record<string, string>;
  /** The file's test database (from `useTestDatabase()`). Left out in unit tests. */
  database?: DatabaseClient;
}

export interface TestApp {
  app: ZappyoApp;
  /** Every log line the app wrote, parsed. */
  logLines: LogLine[];
  /** Close the app, and the database client too when the helper created it. */
  close(): Promise<void>;
}

export async function buildTestApp({
  environment = {},
  database,
}: TestAppOptions = {}): Promise<TestApp> {
  const config = parseConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'info',
    DATABASE_URL: UNUSED_DATABASE_URL,
    ...environment,
  });
  const logLines: LogLine[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, done) {
      logLines.push(LogLineSchema.parse(JSON.parse(chunk.toString())));
      done();
    },
  });
  const isOwnDatabase = database === undefined;
  const appDatabase = database ?? createDatabaseClient({ url: config.database.url });
  const app = await buildApp({
    config,
    logger: createLogger({ level: config.log.level, destination }),
    database: appDatabase,
  });
  return {
    app,
    logLines,
    close: async () => {
      await app.close();
      if (isOwnDatabase) {
        await appDatabase.$disconnect();
      }
    },
  };
}
