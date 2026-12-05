import { describe, expect, it } from 'vitest';

import { ConfigError, DEFAULT_CONCURRENCY, parseConfig } from './config.js';

const REQUIRED = {
  DATABASE_URL: 'postgresql://zappyo:zappyo-local@localhost:5432/zappyo',
  REDIS_URL: 'redis://localhost:6379',
};

describe('worker config', () => {
  it('uses the documented defaults', () => {
    const config = parseConfig(REQUIRED);
    expect(config.concurrency).toEqual(DEFAULT_CONCURRENCY);
    expect(config.shutdownTimeoutMs).toBe(60_000);
    expect(config.environment).toBe('development');
  });

  it('takes a concurrency per queue', () => {
    const config = parseConfig({ ...REQUIRED, WORKER_CONCURRENCY_GAME_PROCESSING: '1' });
    expect(config.concurrency['game-processing']).toBe(1);
    expect(config.concurrency.email).toBe(5);
  });

  it('treats an empty concurrency as the default', () => {
    const config = parseConfig({ ...REQUIRED, WORKER_CONCURRENCY_EMAIL: '' });
    expect(config.concurrency.email).toBe(DEFAULT_CONCURRENCY.email);
  });

  it('names every wrong variable', () => {
    expect(() => parseConfig({ REDIS_URL: 'http://x', WORKER_CONCURRENCY_EMAIL: '0' })).toThrow(
      ConfigError,
    );
    try {
      parseConfig({ REDIS_URL: 'http://x' });
    } catch (error) {
      expect(String(error)).toMatch(/DATABASE_URL[\s\S]*REDIS_URL/);
    }
  });
});
