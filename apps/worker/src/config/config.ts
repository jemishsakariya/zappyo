/**
 * The worker's configuration: every environment variable is read here once and checked with Zod
 * (kyp/backend/conventions.md section 6). No other file reads `process.env`.
 */
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { checkStorageConfig, type StorageConfig } from '@zappyo/storage';
import { QUEUE_NAMES, type QueueName } from '@zappyo/validation';
import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** Default jobs running at once per queue (kyp/backend/jobs-and-worker.md section 2). */
export const DEFAULT_CONCURRENCY: Readonly<Record<QueueName, number>> = {
  'game-processing': 2,
  'media-processing': 4,
  email: 5,
  analytics: 1,
  maintenance: 2,
};

/** `game-processing` → `WORKER_CONCURRENCY_GAME_PROCESSING`. */
export function concurrencyVariableOf(queue: QueueName): string {
  return `WORKER_CONCURRENCY_${queue.toUpperCase().replaceAll('-', '_')}`;
}

/** An empty value (as in .env.example) means "not set". */
function optional<Schema extends z.ZodType>(schema: Schema) {
  return z.preprocess((value) => (value === '' ? undefined : value), schema.optional());
}

const concurrency = optional(z.coerce.number().int().min(1).max(50));

const EnvironmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  DATABASE_URL: z
    .string({ error: 'is required' })
    .regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// connection URL'),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  REDIS_URL: z
    .string({ error: 'is required' })
    .regex(/^rediss?:\/\//, 'must be a redis:// or rediss:// URL'),
  /** The status server (`/health/live`, `/health/ready`). The loopback address keeps it private. */
  WORKER_STATUS_PORT: z.coerce.number().int().min(1).max(65_535).default(4002),
  WORKER_STATUS_HOST: z.string().min(1).default('127.0.0.1'),
  /** How long a shutdown waits for running jobs before it stops them. */
  WORKER_SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(0).default(60_000),
  SMTP_HOST: optional(z.string().min(1)),
  SMTP_PORT: optional(z.coerce.number().int().min(1).max(65_535)),
  /** `true`: TLS from the start (port 465). `false`: STARTTLS (port 587). */
  SMTP_SECURE: optional(z.enum(['true', 'false'])),
  SMTP_USER: optional(z.string().min(1)),
  SMTP_PASSWORD: optional(z.string().min(1)),
  EMAIL_FROM: optional(z.string().min(3)),
  /** The ClamAV daemon. Required: builds are never processed without a malware scan. */
  CLAMAV_HOST: z.string({ error: 'is required' }).min(1, 'is required'),
  CLAMAV_PORT: z.coerce.number().int().min(1).max(65_535).default(3310),
  /** How the worker reaches the API's `/internal/*` routes (decision BE-0010). */
  API_INTERNAL_URL: z
    .string({ error: 'is required' })
    .regex(
      /^https?:\/\/[^/]+\/?$/,
      'must be an http:// or https:// origin, for example http://localhost:4000',
    ),
  /** Sent with every internal call. The same value as the API's. */
  API_INTERNAL_SECRET: z.string({ error: 'is required' }).min(32, 'must be at least 32 characters'),
  /**
   * How the worker reaches the website's `/internal/revalidate` (kyp/backend/caching.md section 7). Required
   * in production; without it, outside production, admin changes reach the website only at its cache time
   * limit.
   */
  WEB_INTERNAL_URL: optional(
    z
      .string()
      .regex(
        /^https?:\/\/[^/]+\/?$/,
        'must be an http:// or https:// origin, for example http://localhost:3000',
      ),
  ),
  /** Sent with every refresh. The same value as the website's. */
  REVALIDATE_SECRET: optional(z.string().min(32, 'must be at least 32 characters')),
  /** Where builds are downloaded and extracted while they are processed. A private, local folder. */
  WORKER_TEMP_DIR: optional(z.string().min(1)),
  ...Object.fromEntries(QUEUE_NAMES.map((queue) => [concurrencyVariableOf(queue), concurrency])),
});

export type LogLevel = (typeof LOG_LEVELS)[number];

export interface Config {
  readonly environment: 'development' | 'test' | 'production';
  readonly log: { readonly level: LogLevel };
  readonly database: { readonly url: string; readonly poolMax: number };
  readonly redis: { readonly url: string };
  readonly shutdownTimeoutMs: number;
  readonly status: { readonly port: number; readonly host: string };
  readonly concurrency: Readonly<Record<QueueName, number>>;
  /** Where files live (kyp/backend/storage.md), from `STORAGE_*`. */
  readonly storage: StorageConfig;
  /** The ClamAV daemon (kyp/backend/game-pipeline.md section 6). */
  readonly clamav: { readonly host: string; readonly port: number };
  /** The folder for build work folders (`WORKER_TEMP_DIR`, else `zappyo-worker` in the system temp). */
  readonly tempDir: string;
  /** The API's `/internal/*` routes (`API_INTERNAL_URL`, `API_INTERNAL_SECRET`). */
  readonly internalApi: { readonly url: string; readonly secret: string };
  /** The website's refresh endpoint (`WEB_INTERNAL_URL`, `REVALIDATE_SECRET`); `null` when not set. */
  readonly website: { readonly url: string; readonly revalidateSecret: string } | null;
  readonly email: {
    readonly from: string;
    /** `null`: no SMTP server; outside production the emails are written to the log instead. */
    readonly smtp: {
      readonly host: string;
      readonly port: number;
      readonly secure: boolean;
      readonly user: string | undefined;
      readonly password: string | undefined;
    } | null;
  };
}

const DEVELOPMENT_SENDER = 'Zappyo <no-reply@zappyo.local>';

/** Thrown when variables are missing or wrong. The message names every one of them. */
export class ConfigError extends Error {
  constructor(problems: ReadonlyArray<{ variable: string; message: string }>) {
    const lines = problems.map((problem) => `  ${problem.variable}: ${problem.message}`);
    super(`Invalid environment variables (see .env.example):\n${lines.join('\n')}`);
    this.name = 'ConfigError';
  }
}

export function parseConfig(environment: Record<string, string | undefined>): Config {
  const result = EnvironmentSchema.safeParse(environment);
  const storage = checkStorageConfig(environment);
  if (!result.success || !storage.success) {
    throw new ConfigError([
      ...(result.success
        ? []
        : result.error.issues.map((issue) => ({
            variable: issue.path.join('.'),
            message: issue.message,
          }))),
      ...(storage.success ? [] : storage.problems),
    ]);
  }
  const env = result.data;
  if (env.WEB_INTERNAL_URL !== undefined && env.REVALIDATE_SECRET === undefined) {
    throw new ConfigError([
      { variable: 'REVALIDATE_SECRET', message: 'is required when WEB_INTERNAL_URL is set' },
    ]);
  }
  if (env.NODE_ENV === 'production') {
    const missing = (['SMTP_HOST', 'EMAIL_FROM', 'WEB_INTERNAL_URL'] as const).filter(
      (name) => env[name] === undefined,
    );
    if (missing.length > 0) {
      throw new ConfigError(
        missing.map((variable) => ({ variable, message: 'is required in production' })),
      );
    }
  }
  const perQueue = Object.fromEntries(
    QUEUE_NAMES.map((queue) => {
      const value: unknown = Reflect.get(env, concurrencyVariableOf(queue));
      return [queue, typeof value === 'number' ? value : DEFAULT_CONCURRENCY[queue]];
    }),
  );
  return Object.freeze({
    environment: env.NODE_ENV,
    log: Object.freeze({ level: env.LOG_LEVEL }),
    database: Object.freeze({ url: env.DATABASE_URL, poolMax: env.DATABASE_POOL_MAX }),
    redis: Object.freeze({ url: env.REDIS_URL }),
    shutdownTimeoutMs: env.WORKER_SHUTDOWN_TIMEOUT_MS,
    status: Object.freeze({ port: env.WORKER_STATUS_PORT, host: env.WORKER_STATUS_HOST }),
    concurrency: Object.freeze({ ...DEFAULT_CONCURRENCY, ...perQueue }),
    storage: storage.config,
    clamav: Object.freeze({ host: env.CLAMAV_HOST, port: env.CLAMAV_PORT }),
    tempDir: env.WORKER_TEMP_DIR ?? join(tmpdir(), 'zappyo-worker'),
    internalApi: Object.freeze({ url: env.API_INTERNAL_URL, secret: env.API_INTERNAL_SECRET }),
    website:
      env.WEB_INTERNAL_URL === undefined || env.REVALIDATE_SECRET === undefined
        ? null
        : Object.freeze({ url: env.WEB_INTERNAL_URL, revalidateSecret: env.REVALIDATE_SECRET }),
    email: Object.freeze({
      from: env.EMAIL_FROM ?? DEVELOPMENT_SENDER,
      smtp:
        env.SMTP_HOST === undefined
          ? null
          : Object.freeze({
              host: env.SMTP_HOST,
              port: env.SMTP_PORT ?? (env.SMTP_SECURE === 'true' ? 465 : 587),
              secure: env.SMTP_SECURE === 'true',
              user: env.SMTP_USER,
              password: env.SMTP_PASSWORD,
            }),
    }),
  });
}

export function loadConfig(): Config {
  return parseConfig(process.env);
}
