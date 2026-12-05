/**
 * Give one test file a Redis client and its own key scope, so files never share keys
 * (kyp/backend/testing.md section 2). Call `useTestRedis()` at the top of an integration test file.
 */
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';

import { pino } from 'pino';
import { afterAll, beforeAll, inject } from 'vitest';

import {
  createRedisClient,
  createRedisKeys,
  type RedisClient,
  type RedisKeys,
} from '../../src/common/cache/redis.js';

export interface TestRedis {
  readonly client: RedisClient;
  /** Key builder with this file's scope: `zappyo:test:{scope}:…`. */
  readonly keys: RedisKeys;
}

export function useTestRedis(): TestRedis {
  const scope = `t${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const keys = createRedisKeys('test', scope);
  let client: RedisClient | undefined;

  beforeAll(async () => {
    client = createRedisClient({ url: inject('redisUrl'), logger: pino({ level: 'silent' }) });
    // The client connects in the background and refuses commands until then; tests wait for it.
    if (client.status !== 'ready') {
      await once(client, 'ready');
    }
    await client.ping();
  });

  afterAll(async () => {
    if (client === undefined) {
      return;
    }
    const leftovers = await client.keys(`zappyo:test:${scope}:*`);
    if (leftovers.length > 0) {
      await client.del(...leftovers);
    }
    client.disconnect();
  });

  return {
    get client() {
      if (client === undefined) {
        throw new Error('The test Redis client is ready only inside tests and hooks.');
      }
      return client;
    },
    keys,
  };
}

/** A client for an address nobody listens on: every command fails at once, as when Redis is down. */
export function createUnreachableRedis(): RedisClient {
  return createRedisClient({ url: 'redis://127.0.0.1:1', logger: pino({ level: 'silent' }) });
}
