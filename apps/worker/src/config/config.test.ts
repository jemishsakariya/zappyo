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
    expect(config.status).toEqual({ port: 4002, host: '127.0.0.1' });
  });

  it('takes the status server port and host', () => {
    const config = parseConfig({
      ...REQUIRED,
      WORKER_STATUS_PORT: '9000',
      WORKER_STATUS_HOST: '0.0.0.0',
    });
    expect(config.status).toEqual({ port: 9000, host: '0.0.0.0' });
    expect(() => parseConfig({ ...REQUIRED, WORKER_STATUS_PORT: '0' })).toThrow(ConfigError);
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

  it('has no SMTP server unless one is set, and needs one in production', () => {
    expect(parseConfig(REQUIRED).email.smtp).toBeNull();
    expect(
      parseConfig({
        ...REQUIRED,
        SMTP_HOST: 'smtp.gmail.com',
        SMTP_SECURE: 'true',
        SMTP_USER: 'team@example.com',
        SMTP_PASSWORD: 'app-password',
        EMAIL_FROM: 'Zappyo <team@example.com>',
      }).email,
    ).toEqual({
      from: 'Zappyo <team@example.com>',
      smtp: {
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        user: 'team@example.com',
        password: 'app-password',
      },
    });
    expect(() => parseConfig({ ...REQUIRED, NODE_ENV: 'production' })).toThrow(
      /SMTP_HOST[\s\S]*EMAIL_FROM/,
    );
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
