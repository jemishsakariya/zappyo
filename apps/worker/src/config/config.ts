/**
 * The worker's configuration: every environment variable is read here once and checked with Zod
 * (kyp/backend/conventions.md section 6). No other file reads `process.env`.
 */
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

/** An empty value (as in .env.example) means "use the default". */
const concurrency = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.coerce.number().int().min(1).max(50).optional(),
);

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
  /** How long a shutdown waits for running jobs before it stops them. */
  WORKER_SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(0).default(60_000),
  ...Object.fromEntries(QUEUE_NAMES.map((queue) => [concurrencyVariableOf(queue), concurrency])),
});

export type LogLevel = (typeof LOG_LEVELS)[number];

export interface Config {
  readonly environment: 'development' | 'test' | 'production';
  readonly log: { readonly level: LogLevel };
  readonly database: { readonly url: string; readonly poolMax: number };
  readonly redis: { readonly url: string };
  readonly shutdownTimeoutMs: number;
  readonly concurrency: Readonly<Record<QueueName, number>>;
}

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
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map((issue) => ({
        variable: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  const env = result.data;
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
    concurrency: Object.freeze({ ...DEFAULT_CONCURRENCY, ...perQueue }),
  });
}

export function loadConfig(): Config {
  return parseConfig(process.env);
}
