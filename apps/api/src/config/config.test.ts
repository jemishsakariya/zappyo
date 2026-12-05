import { describe, expect, it } from 'vitest';

import { ConfigError, parseConfig } from './config.js';

describe('parseConfig', () => {
  it('builds the config from valid values', () => {
    const config = parseConfig({
      NODE_ENV: 'production',
      LOG_LEVEL: 'warn',
      API_HOST: '127.0.0.1',
      API_PORT: '4100',
      API_TRUSTED_PROXIES: '10.0.0.0/8, 127.0.0.1',
    });

    expect(config).toEqual({
      environment: 'production',
      isProduction: true,
      log: { level: 'warn' },
      server: { host: '127.0.0.1', port: 4100, trustedProxies: ['10.0.0.0/8', '127.0.0.1'] },
      docs: { enabled: false },
    });
  });

  it('uses safe defaults for optional variables', () => {
    const config = parseConfig({});

    expect(config.environment).toBe('development');
    expect(config.server.port).toBe(4000);
    expect(config.server.trustedProxies).toEqual([]);
    expect(config.docs.enabled).toBe(true);
  });

  it('returns a frozen object', () => {
    const config = parseConfig({});

    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.server)).toBe(true);
  });

  it('names a variable with the wrong type', () => {
    expect(() => parseConfig({ API_PORT: 'four thousand' })).toThrow(/API_PORT/);
  });

  it('names every wrong variable at once', () => {
    const error: unknown = (() => {
      try {
        parseConfig({ NODE_ENV: 'staging', API_TRUSTED_PROXIES: 'not-an-ip' });
      } catch (caught) {
        return caught;
      }
      return null;
    })();

    expect(error).toBeInstanceOf(ConfigError);
    expect(error).toMatchObject({ variables: ['NODE_ENV', 'API_TRUSTED_PROXIES'] });
  });

  it.each(['10.0.0.0/33', '::1/129', '1.2.3'])('refuses the proxy entry %j', (entry) => {
    expect(() => parseConfig({ API_TRUSTED_PROXIES: entry })).toThrow(/API_TRUSTED_PROXIES/);
  });
});
