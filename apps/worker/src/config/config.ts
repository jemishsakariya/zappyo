/**
 * The worker's configuration: every environment variable is read here once and checked with Zod
 * (kyp/backend/conventions.md section 6). No other file reads `process.env`.
 */
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { checkMonitoringConfig, type MonitoringConfig } from '@zappyo/monitoring';
import { checkStorageConfig, type StorageConfig } from '@zappyo/storage';
import { QUEUE_NAMES, type QueueName } from '@zappyo/validation';
import { z } from 'zod';

/** Cloudflare's API (P8-PL-05). */
export const CLOUDFLARE_API_URL = 'https://api.cloudflare.com/client/v4';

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

/** A threshold of the operations health check: a whole number from 1, with its default. */
function threshold(defaultValue: number, max: number) {
  return z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(1).max(max).default(defaultValue),
  );
}

/** An absolute file or folder path the operations health check reads; empty or left out: not checked. */
const checkedPath = optional(z.string().regex(/^\//, 'must be an absolute path'));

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
  /**
   * The operations health check (P8-BE-12, BE-0041): what it reads besides the queues, the database, the
   * temporary folder and ClamAV, and when it reports a problem. Every path is optional: a check without its
   * path is skipped with a log line.
   */
  OPERATIONS_DATA_VOLUME_PATH: checkedPath,
  OPERATIONS_BACKUP_MARKER_PATH: checkedPath,
  OPERATIONS_TLS_CERTIFICATE_PATH: checkedPath,
  OPERATIONS_QUEUE_WAITING_MAX: threshold(500, 1_000_000),
  OPERATIONS_OLDEST_WAITING_MINUTES: threshold(15, 10_080),
  OPERATIONS_FAILED_JOBS_PER_HOUR: threshold(5, 100_000),
  OPERATIONS_FAILED_BUILDS_PER_HOUR: threshold(3, 100_000),
  OPERATIONS_DISK_FREE_PERCENT_MIN: threshold(10, 99),
  OPERATIONS_BACKUP_MAX_AGE_HOURS: threshold(26, 8_760),
  OPERATIONS_CERTIFICATE_MIN_DAYS: threshold(14, 365),
  OPERATIONS_CLAMAV_SIGNATURES_MAX_AGE_HOURS: threshold(48, 8_760),
  /**
   * Cloudflare's cache purge for `disable-game-origin` (P8-PL-05, infrastructure/cloudflare/README.md). Both
   * or neither; neither means no CDN is in front of the game hosts and the job has nothing to purge.
   */
  CLOUDFLARE_ZONE_ID: optional(
    z.string().regex(/^[0-9a-f]{32}$/, 'must be a zone id: 32 lowercase hexadecimal characters'),
  ),
  CLOUDFLARE_PURGE_TOKEN: optional(
    z
      .string()
      .min(20, 'must be an API token')
      .regex(/^[\w-]+$/, 'must be an API token: letters, digits, "-" and "_" only'),
  ),
  /** Only tests change it, to a stand-in on this machine; production refuses anything but HTTPS. */
  CLOUDFLARE_API_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z
      .string()
      .regex(/^https?:\/\/[^/\s]+(\/\S*)?$/, 'must be an http:// or https:// URL')
      .default(CLOUDFLARE_API_URL),
  ),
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
  /** The error tracker (`SENTRY_*`, BE-0040); `dsn: null` sends nothing. */
  readonly monitoring: MonitoringConfig;
  /** The operations health check (`OPERATIONS_*`, P8-BE-12). */
  readonly operations: OperationsConfig;
  /** Cloudflare's cache purge (`CLOUDFLARE_*`, P8-PL-05); `null`: no CDN, nothing to purge. */
  readonly edgeCache: {
    readonly apiUrl: string;
    readonly zoneId: string;
    readonly token: string;
    /** `GAME_DOMAIN`: a game's host is `{gameKey}.{gameDomain}`. */
    readonly gameDomain: string;
  } | null;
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

/** When the operations health check reports a problem (BE-0041). */
export interface OperationsThresholds {
  /** A queue with more waiting jobs than this. */
  readonly queueWaitingMax: number;
  /** A job that has waited longer than this. */
  readonly oldestWaitingMinutes: number;
  /** At least this many jobs of one queue failed for good in the last hour. */
  readonly failedJobsPerHour: number;
  /** At least this many builds failed in the last hour. */
  readonly failedBuildsPerHour: number;
  /** Less free space than this share of a disk. */
  readonly diskFreePercentMin: number;
  /** The newest backup is older than this. */
  readonly backupMaxAgeHours: number;
  /** The TLS certificate expires within this many days. */
  readonly certificateMinDays: number;
  /** ClamAV's signatures were built longer ago than this. */
  readonly clamavSignaturesMaxAgeHours: number;
}

export interface OperationsConfig {
  /** The server's data volume (database, storage); `null`: only the temporary folder's disk is checked. */
  readonly dataVolumePath: string | null;
  /** A file the backup job touches after each good backup; `null`: the backup check is skipped. */
  readonly backupMarkerPath: string | null;
  /** The proxy's certificate (PEM); `null`: the certificate check is skipped. */
  readonly tlsCertificatePath: string | null;
  readonly thresholds: OperationsThresholds;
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
  const monitoring = checkMonitoringConfig(environment, result.data?.NODE_ENV ?? 'development');
  if (!result.success || !storage.success || !monitoring.success) {
    throw new ConfigError([
      ...(result.success
        ? []
        : result.error.issues.map((issue) => ({
            variable: issue.path.join('.'),
            message: issue.message,
          }))),
      ...(storage.success ? [] : storage.problems),
      ...(monitoring.success ? [] : monitoring.problems),
    ]);
  }
  const env = result.data;
  if (env.WEB_INTERNAL_URL !== undefined && env.REVALIDATE_SECRET === undefined) {
    throw new ConfigError([
      { variable: 'REVALIDATE_SECRET', message: 'is required when WEB_INTERNAL_URL is set' },
    ]);
  }
  if ((env.CLOUDFLARE_ZONE_ID === undefined) !== (env.CLOUDFLARE_PURGE_TOKEN === undefined)) {
    throw new ConfigError([
      {
        variable:
          env.CLOUDFLARE_ZONE_ID === undefined ? 'CLOUDFLARE_ZONE_ID' : 'CLOUDFLARE_PURGE_TOKEN',
        message: 'is required with the other CLOUDFLARE_ variable (set both, or neither)',
      },
    ]);
  }
  if (env.NODE_ENV === 'production' && !env.CLOUDFLARE_API_URL.startsWith('https://')) {
    throw new ConfigError([
      { variable: 'CLOUDFLARE_API_URL', message: 'must be an https:// URL in production' },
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
    monitoring: monitoring.config,
    operations: Object.freeze({
      dataVolumePath: env.OPERATIONS_DATA_VOLUME_PATH ?? null,
      backupMarkerPath: env.OPERATIONS_BACKUP_MARKER_PATH ?? null,
      tlsCertificatePath: env.OPERATIONS_TLS_CERTIFICATE_PATH ?? null,
      thresholds: Object.freeze({
        queueWaitingMax: env.OPERATIONS_QUEUE_WAITING_MAX,
        oldestWaitingMinutes: env.OPERATIONS_OLDEST_WAITING_MINUTES,
        failedJobsPerHour: env.OPERATIONS_FAILED_JOBS_PER_HOUR,
        failedBuildsPerHour: env.OPERATIONS_FAILED_BUILDS_PER_HOUR,
        diskFreePercentMin: env.OPERATIONS_DISK_FREE_PERCENT_MIN,
        backupMaxAgeHours: env.OPERATIONS_BACKUP_MAX_AGE_HOURS,
        certificateMinDays: env.OPERATIONS_CERTIFICATE_MIN_DAYS,
        clamavSignaturesMaxAgeHours: env.OPERATIONS_CLAMAV_SIGNATURES_MAX_AGE_HOURS,
      }),
    }),
    edgeCache:
      env.CLOUDFLARE_ZONE_ID === undefined || env.CLOUDFLARE_PURGE_TOKEN === undefined
        ? null
        : Object.freeze({
            apiUrl: env.CLOUDFLARE_API_URL,
            zoneId: env.CLOUDFLARE_ZONE_ID,
            token: env.CLOUDFLARE_PURGE_TOKEN,
            gameDomain: storage.config.gameDomain,
          }),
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
