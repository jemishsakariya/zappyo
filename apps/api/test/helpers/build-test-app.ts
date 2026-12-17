/**
 * Build the real app for a test, with a test config and a logger whose lines the test can read.
 * Requests go through `app.inject()`, so no network port is opened (kyp/backend/testing.md section 2).
 */
import { Writable } from 'node:stream';

import { createDatabaseClient, type DatabaseClient } from '@zappyo/database';
import { REVALIDATE_WEB_CACHE, type SendEmailPayload } from '@zappyo/validation';
import { z } from 'zod';

import { buildApp, type AppDependencies } from '../../src/app.js';
import type { RedisClient, RedisKeys } from '../../src/common/cache/redis.js';
import type { EmailOutbox } from '../../src/common/email/index.js';
import type { JobProducer } from '../../src/common/queues/job-producer.js';
import type { ZappyoApp } from '../../src/common/http/app-types.js';
import { createLogger } from '../../src/common/logger/logger.js';
import type { RateLimitRules } from '../../src/common/rate-limit/buckets.js';
import type { Clock } from '../../src/common/time/clock.js';
import type { LockoutPolicy } from '../../src/modules/admin-auth/index.js';
import { parseConfig } from '../../src/config/config.js';
import { createUnreachableRedis } from './test-redis.js';

const LogLineSchema = z.record(z.string(), z.unknown());
export type LogLine = z.infer<typeof LogLineSchema>;

/**
 * Unit tests that never touch the database use a client for an address nobody listens on. Prisma
 * connects only on the first query, so building the app costs nothing.
 */
const UNUSED_DATABASE_URL = 'postgresql://unused:unused@127.0.0.1:1/unused';

/** Over https, so tests see the real `__Host-` cookies and `Secure` flag. */
export const TEST_WEB_ORIGIN = 'https://zappyo.test';
export const TEST_ADMIN_ORIGIN = 'https://admin.zappyo.test';

/**
 * Storage settings for an address nobody listens on: unit tests never reach storage, so the ready check
 * sees it "down". Integration tests that need real Garage pass `useTestStorageEnv()` as `environment`.
 */
export const UNREACHABLE_STORAGE_ENV: Record<string, string> = {
  STORAGE_ENDPOINT: 'http://127.0.0.1:1',
  STORAGE_REGION: 'garage',
  STORAGE_ACCESS_KEY_ID: 'GK-unused',
  STORAGE_SECRET_ACCESS_KEY: 'unused',
  STORAGE_FORCE_PATH_STYLE: 'true',
  STORAGE_MEDIA_PUBLIC_BASE_URL: 'https://assets.zappyo.test',
  GAME_DOMAIN: 'play.zappyo.test',
  GAME_DOMAIN_PROTOCOL: 'https',
};

/** A fixed key for tests only. */
export const TEST_ENCRYPTION_KEY = '0123456789abcdef'.repeat(4);
/** The tests' `HASH_KEY`: IP, voter and rate-limit subject hashes. */
export const TEST_HASH_KEY = 'fedcba9876543210'.repeat(4);
/** The secret the proxy's checks carry in tests. */
export const TEST_INTERNAL_SECRET = 'test-internal-secret-0123456789abcdef';

export interface TestAppOptions {
  /** Environment values on top of the test defaults. */
  environment?: Record<string, string>;
  /** The file's test database (from `useTestDatabase()`). Left out in unit tests. */
  database?: DatabaseClient;
  /** The file's Redis client and keys (from `useTestRedis()`). Left out in unit tests: Redis is "down". */
  redis?: { client: RedisClient; keys: RedisKeys };
  /** Smaller rate limits for a test. */
  rateLimits?: RateLimitRules;
  /** A manual clock (`createManualClock`) for tests that move time forward. */
  clock?: Clock;
  /** Other admin lockout numbers for a test. */
  lockoutPolicy?: LockoutPolicy;
  /** Replaces the capturing outbox, for example with one that fails. */
  emailOutbox?: EmailOutbox;
  /** Replaces the capturing job producer, for example with one that fails. */
  jobs?: JobProducer;
  /** Reads the job queues for the system views; tests pass one on their own queue prefix. */
  queues?: AppDependencies['queues'];
  /** How the external game URL check connects: a local resolver, certificate and address rule. */
  externalFetch?: AppDependencies['externalFetch'];
  /** Where errors are reported; tests pass one over a recording transport. Off by default. */
  monitor?: AppDependencies['monitor'];
}

/** A job the app added, as the capturing producer saw it. */
export interface QueuedJob {
  name: string;
  payload: unknown;
  /** Present when the job was added with `replaceFinished`. */
  replaceFinished?: true;
  /** Present when the job was added with a delay. */
  delayMs?: number;
}

export interface TestApp {
  app: ZappyoApp;
  /** Every log line the app wrote, parsed. */
  logLines: LogLine[];
  /** Every email the app queued (unless the test passed its own `emailOutbox`). */
  emails: SendEmailPayload[];
  /**
   * Every job the app added (unless the test passed its own `jobs`). Emails go to `emails` and website
   * cache refreshes to `cacheRefreshes` instead.
   */
  jobs: QueuedJob[];
  /** The tags of each `revalidate-web-cache` job the app added, one list per job. */
  cacheRefreshes: string[][];
  /** Close the app, and the clients the helper created itself. */
  close(): Promise<void>;
}

export async function buildTestApp({
  environment = {},
  database,
  redis,
  rateLimits,
  clock,
  lockoutPolicy,
  emailOutbox,
  jobs,
  queues,
  externalFetch,
  monitor,
}: TestAppOptions = {}): Promise<TestApp> {
  const config = parseConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'info',
    DATABASE_URL: UNUSED_DATABASE_URL,
    REDIS_URL: 'redis://127.0.0.1:1',
    WEB_ORIGIN: TEST_WEB_ORIGIN,
    ADMIN_ORIGIN: TEST_ADMIN_ORIGIN,
    ENCRYPTION_KEY: TEST_ENCRYPTION_KEY,
    HASH_KEY: TEST_HASH_KEY,
    API_INTERNAL_SECRET: TEST_INTERNAL_SECRET,
    // Tests never call Cloudflare (decision 0029): only the dummy token passes.
    BOT_CHECK_MODE: 'test',
    ...UNREACHABLE_STORAGE_ENV,
    ...environment,
  });
  const logLines: LogLine[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, done) {
      logLines.push(LogLineSchema.parse(JSON.parse(chunk.toString())));
      done();
    },
  });
  const emails: SendEmailPayload[] = [];
  const capturingOutbox: EmailOutbox = {
    send(email) {
      emails.push(email);
      return Promise.resolve();
    },
  };
  const queuedJobs: QueuedJob[] = [];
  const cacheRefreshes: string[][] = [];
  const capturingJobs: JobProducer = {
    enqueue(spec, payload, options) {
      if (spec.name === REVALIDATE_WEB_CACHE.name) {
        cacheRefreshes.push(REVALIDATE_WEB_CACHE.payload.parse(payload).tags);
        return Promise.resolve(`${spec.name}.${String(cacheRefreshes.length)}`);
      }
      queuedJobs.push({
        name: spec.name,
        payload,
        ...(options.replaceFinished === true ? { replaceFinished: true as const } : {}),
        ...(options.delayMs === undefined ? {} : { delayMs: options.delayMs }),
      });
      return Promise.resolve(`${spec.name}.${String(queuedJobs.length)}`);
    },
    close: () => Promise.resolve(),
  };
  const isOwnDatabase = database === undefined;
  const appDatabase = database ?? createDatabaseClient({ url: config.database.url });
  const ownRedis = redis === undefined ? createUnreachableRedis() : undefined;
  const app = await buildApp({
    config,
    logger: createLogger({ level: config.log.level, destination }),
    database: appDatabase,
    redis: redis?.client ?? ownRedis ?? createUnreachableRedis(),
    ...(redis === undefined ? {} : { redisKeys: redis.keys }),
    ...(rateLimits === undefined ? {} : { rateLimits }),
    ...(clock === undefined ? {} : { clock }),
    ...(lockoutPolicy === undefined ? {} : { lockoutPolicy }),
    emailOutbox: emailOutbox ?? capturingOutbox,
    jobs: jobs ?? capturingJobs,
    ...(queues === undefined ? {} : { queues }),
    ...(externalFetch === undefined ? {} : { externalFetch }),
    ...(monitor === undefined ? {} : { monitor }),
  });
  return {
    app,
    logLines,
    emails,
    jobs: queuedJobs,
    cacheRefreshes,
    close: async () => {
      await app.close();
      if (isOwnDatabase) {
        await appDatabase.$disconnect();
      }
      ownRedis?.disconnect();
    },
  };
}
