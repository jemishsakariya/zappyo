/**
 * The API's one Redis client and the key builder (kyp/backend/caching.md section 3).
 * Every key looks like `zappyo:{env}:{area}:{rest}`, so development, test and production never mix.
 */
import { Redis } from 'ioredis';
import type { Logger } from 'pino';

export type RedisClient = Redis;

export interface RedisClientOptions {
  url: string;
  logger: Logger;
}

/**
 * Commands fail fast while Redis is down instead of waiting in a queue, so callers can fall back
 * (kyp/backend/caching.md rule 4). The client keeps trying to reconnect in the background.
 */
export function createRedisClient({ url, logger }: RedisClientOptions): RedisClient {
  const client = new Redis(url, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 2_000,
    commandTimeout: 2_000,
    retryStrategy: (attempt) => Math.min(attempt * 200, 2_000),
  });
  let lastWarningAt = 0;
  client.on('error', (error: Error) => {
    // Reconnect errors repeat many times a second while Redis is down; log at most one every 10 s.
    if (Date.now() - lastWarningAt > 10_000) {
      lastWarningAt = Date.now();
      logger.warn({ err: error }, 'redis connection problem');
    }
  });
  client.connect().catch(() => undefined);
  return client;
}

const ENVIRONMENT_SHORT_NAMES = { development: 'dev', test: 'test', production: 'prod' } as const;

export type RedisArea =
  'sess:admin' | 'sess:player' | 'rl' | 'lock' | 'idem' | 'cache' | 'origin' | 'analytics' | 'totp';

export interface RedisKeys {
  /** Build `zappyo:{env}[:{scope}]:{area}:{part}:{part}…`. Parts must be non-empty and contain no spaces. */
  key(area: RedisArea, ...parts: string[]): string;
}

/**
 * @param scope Extra segment after the environment. Tests give each file its own scope so files never
 *   share keys; apps leave it out.
 */
export function createRedisKeys(
  environment: keyof typeof ENVIRONMENT_SHORT_NAMES,
  scope?: string,
): RedisKeys {
  const prefix = ['zappyo', ENVIRONMENT_SHORT_NAMES[environment], scope].filter(Boolean).join(':');
  return {
    key(area, ...parts) {
      for (const part of parts) {
        if (part.length === 0 || /\s/.test(part)) {
          throw new Error(`Invalid Redis key part ${JSON.stringify(part)} in area ${area}.`);
        }
      }
      return [prefix, area, ...parts].join(':');
    },
  };
}
