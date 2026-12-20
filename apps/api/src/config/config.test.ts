import { describe, expect, it } from 'vitest';

import { ConfigError, parseConfig } from './config.js';

/** Storage variables (all required; checked by @zappyo/storage). */
const STORAGE = {
  STORAGE_ENDPOINT: 'http://localhost:3900',
  STORAGE_REGION: 'garage',
  STORAGE_ACCESS_KEY_ID: 'GK-test',
  STORAGE_SECRET_ACCESS_KEY: 'secret',
  STORAGE_FORCE_PATH_STYLE: 'true',
  STORAGE_MEDIA_PUBLIC_BASE_URL: 'http://localhost:8080',
  GAME_DOMAIN: 'games.localhost:8080',
  GAME_DOMAIN_PROTOCOL: 'http',
};

/** The variables that have no default. */
const REQUIRED = {
  DATABASE_URL: 'postgresql://user:password@localhost:5432/zappyo',
  REDIS_URL: 'redis://localhost:6379',
  WEB_ORIGIN: 'http://localhost:3000',
  ADMIN_ORIGIN: 'http://localhost:3001',
  ENCRYPTION_KEY: '1111111111111111111111111111111111111111111111111111111111111111',
  HASH_KEY: '2222222222222222222222222222222222222222222222222222222222222222',
  API_INTERNAL_SECRET: 'unit-test-internal-secret-0123456789',
  BOT_CHECK_SECRET_KEY: '1x0000000000000000000000000000000AA',
  ...STORAGE,
};

describe('parseConfig', () => {
  it('builds the config from valid values', () => {
    const config = parseConfig({
      NODE_ENV: 'production',
      LOG_LEVEL: 'warn',
      API_HOST: '127.0.0.1',
      API_PORT: '4100',
      API_TRUSTED_PROXIES: '10.0.0.0/8, 127.0.0.1',
      DATABASE_URL: 'postgresql://user:password@db:5432/zappyo',
      DATABASE_POOL_MAX: '20',
      REDIS_URL: 'rediss://cache:6380',
      WEB_ORIGIN: 'https://zappyo.games',
      ADMIN_ORIGIN: 'https://admin.zappyo.games',
      ENCRYPTION_KEY: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      API_INTERNAL_SECRET: 'production-internal-secret-0123456789',
      API_WEBSITE_SECRET: 'production-website-secret-0123456789',
      ENCRYPTION_KEY_VERSION: '3',
      ENCRYPTION_KEYS_PREVIOUS:
        '2:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      HASH_KEY: 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
      ...STORAGE,
      STORAGE_ENDPOINT: 'https://storage.internal',
      STORAGE_MEDIA_PUBLIC_BASE_URL: 'https://assets.zappyo.games',
      GAME_DOMAIN: 'zappyo.games',
      GAME_DOMAIN_PROTOCOL: 'https',
      GAME_KEY_PREFIX: 's',
      BOT_CHECK_MODE: 'turnstile',
      BOT_CHECK_SECRET_KEY: 'production-turnstile-secret',
      SENTRY_DSN: 'https://public@o1.ingest.sentry.io/123',
      SENTRY_RELEASE: '4cfc7bb',
    });

    expect(config).toEqual({
      environment: 'production',
      isProduction: true,
      log: { level: 'warn' },
      server: { host: '127.0.0.1', port: 4100, trustedProxies: ['10.0.0.0/8', '127.0.0.1'] },
      docs: { enabled: false },
      database: { url: 'postgresql://user:password@db:5432/zappyo', poolMax: 20 },
      redis: { url: 'rediss://cache:6380' },
      sites: { webOrigin: 'https://zappyo.games', adminOrigin: 'https://admin.zappyo.games' },
      internal: { secret: 'production-internal-secret-0123456789' },
      website: { secret: 'production-website-secret-0123456789' },
      cookies: { adminSecure: true, webSecure: true },
      encryption: {
        current: {
          version: 3,
          keyHex: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        },
        previous: [
          {
            version: 2,
            keyHex: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
          },
        ],
      },
      hashing: { keyHex: 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc' },
      storage: {
        endpoint: 'https://storage.internal',
        publicEndpoint: 'https://storage.internal',
        region: 'garage',
        accessKeyId: 'GK-test',
        secretAccessKey: 'secret',
        forcePathStyle: true,
        buckets: { quarantine: 'zappyo-quarantine', games: 'zappyo-games', media: 'zappyo-media' },
        mediaPublicBaseUrl: 'https://assets.zappyo.games',
        gameDomain: 'zappyo.games',
        gameDomainProtocol: 'https',
      },
      games: { keyPrefix: 's' },
      botCheck: { mode: 'turnstile', secretKey: 'production-turnstile-secret' },
      analytics: { countsAutomatedBrowsers: false },
      monitoring: {
        dsn: 'https://public@o1.ingest.sentry.io/123',
        environment: 'production',
        release: '4cfc7bb',
      },
    });
  });

  it('uses safe defaults for optional variables', () => {
    const config = parseConfig(REQUIRED);

    expect(config.environment).toBe('development');
    expect(config.server.port).toBe(4000);
    expect(config.server.trustedProxies).toEqual([]);
    expect(config.docs.enabled).toBe(true);
    // No DSN: nothing is ever sent to the error tracker.
    expect(config.monitoring).toEqual({ dsn: null, environment: 'development', release: null });
    expect(config.encryption).toEqual({
      current: { version: 1, keyHex: REQUIRED.ENCRYPTION_KEY },
      previous: [],
    });
  });

  it('reads the first letter of new game keys: g by default, one lowercase letter only', () => {
    expect(parseConfig(REQUIRED).games).toEqual({ keyPrefix: 'g' });
    expect(parseConfig({ ...REQUIRED, GAME_KEY_PREFIX: 's' }).games).toEqual({ keyPrefix: 's' });
    for (const value of ['S', 'st', '1', '-']) {
      expect(() => parseConfig({ ...REQUIRED, GAME_KEY_PREFIX: value })).toThrow(
        /GAME_KEY_PREFIX: must be one lowercase letter/,
      );
    }
  });

  it('reads the bot check: Turnstile by default with its secret, or the test mode outside production', () => {
    expect(parseConfig(REQUIRED).botCheck).toEqual({
      mode: 'turnstile',
      secretKey: '1x0000000000000000000000000000000AA',
    });
    expect(parseConfig({ ...REQUIRED, BOT_CHECK_MODE: 'test' }).botCheck).toEqual({ mode: 'test' });
    expect(() => parseConfig({ ...REQUIRED, BOT_CHECK_SECRET_KEY: '' })).toThrow(
      /BOT_CHECK_SECRET_KEY: is required when BOT_CHECK_MODE is turnstile/,
    );
    expect(() => parseConfig({ ...REQUIRED, BOT_CHECK_MODE: 'captcha' })).toThrow(/BOT_CHECK_MODE/);
  });

  it('refuses to start with the bot check in test mode in production', () => {
    expect(() =>
      parseConfig({
        ...REQUIRED,
        NODE_ENV: 'production',
        WEB_ORIGIN: 'https://zappyo.games',
        ADMIN_ORIGIN: 'https://admin.zappyo.games',
        API_WEBSITE_SECRET: 'production-website-secret-0123456789',
        BOT_CHECK_MODE: 'test',
      }),
    ).toThrow(/BOT_CHECK_MODE: cannot be test in production/);
  });

  it('counts automated browsers only with ANALYTICS_TEST_TRAFFIC=allow, never in production', () => {
    expect(parseConfig(REQUIRED).analytics).toEqual({ countsAutomatedBrowsers: false });
    expect(parseConfig({ ...REQUIRED, ANALYTICS_TEST_TRAFFIC: '' }).analytics).toEqual({
      countsAutomatedBrowsers: false,
    });
    expect(parseConfig({ ...REQUIRED, ANALYTICS_TEST_TRAFFIC: 'allow' }).analytics).toEqual({
      countsAutomatedBrowsers: true,
    });
    expect(() => parseConfig({ ...REQUIRED, ANALYTICS_TEST_TRAFFIC: 'yes' })).toThrow(
      /ANALYTICS_TEST_TRAFFIC/,
    );
    const production = {
      ...REQUIRED,
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://zappyo.games',
      ADMIN_ORIGIN: 'https://admin.zappyo.games',
      API_WEBSITE_SECRET: 'production-website-secret-0123456789',
    };
    expect(parseConfig(production).analytics.countsAutomatedBrowsers).toBe(false);
    expect(() => parseConfig({ ...production, ANALYTICS_TEST_TRAFFIC: 'allow' })).toThrow(
      /ANALYTICS_TEST_TRAFFIC: cannot be set in production/,
    );
  });

  it('returns a frozen object', () => {
    const config = parseConfig(REQUIRED);

    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.server)).toBe(true);
  });

  it('names a missing required variable', () => {
    expect(() => parseConfig({})).toThrow(/DATABASE_URL: is required/);
    expect(() => parseConfig({})).toThrow(/REDIS_URL: is required/);
    expect(() => parseConfig({})).toThrow(/ENCRYPTION_KEY: is required/);
    expect(() => parseConfig({})).toThrow(/HASH_KEY: is required/);
    expect(() => parseConfig({ ...REQUIRED, HASH_KEY: 'abc' })).toThrow(
      /HASH_KEY: must be 64 hex characters/,
    );
    expect(() => parseConfig({})).toThrow(/API_INTERNAL_SECRET: is required/);
    expect(() => parseConfig({ ...REQUIRED, API_INTERNAL_SECRET: 'short' })).toThrow(
      /API_INTERNAL_SECRET: must be at least 32 characters/,
    );
    expect(() => parseConfig({})).toThrow(/STORAGE_ENDPOINT: is required/);
    expect(() => parseConfig({})).toThrow(/GAME_DOMAIN: is required/);
  });

  it('refuses a HASH_KEY that is the current or an older ENCRYPTION_KEY in production', () => {
    const production = {
      ...REQUIRED,
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://zappyo.games',
      ADMIN_ORIGIN: 'https://admin.zappyo.games',
      API_WEBSITE_SECRET: 'production-website-secret-0123456789',
      ENCRYPTION_KEY_VERSION: '2',
      ENCRYPTION_KEYS_PREVIOUS: `1:${'d'.repeat(64)}`,
    };
    expect(parseConfig(production).hashing.keyHex).toBe(REQUIRED.HASH_KEY);
    for (const sameKey of [REQUIRED.ENCRYPTION_KEY, 'D'.repeat(64)]) {
      expect(() => parseConfig({ ...production, HASH_KEY: sameKey })).toThrow(
        /HASH_KEY: must not be an ENCRYPTION_KEY in production/,
      );
    }
  });

  it('uses plain cookies over http (local development)', () => {
    expect(parseConfig(REQUIRED).cookies).toEqual({ adminSecure: false, webSecure: false });
  });

  it('refuses http origins and a missing website secret in production', () => {
    expect(() => parseConfig({ ...REQUIRED, NODE_ENV: 'production' })).toThrow(
      /WEB_ORIGIN: must use https in production[\s\S]*ADMIN_ORIGIN[\s\S]*API_WEBSITE_SECRET: is required in production/,
    );
  });

  it('reads the website secret: optional outside production, empty is none, at least 32 characters', () => {
    expect(parseConfig(REQUIRED).website).toEqual({ secret: null });
    expect(parseConfig({ ...REQUIRED, API_WEBSITE_SECRET: '' }).website).toEqual({ secret: null });
    expect(
      parseConfig({ ...REQUIRED, API_WEBSITE_SECRET: 'local-website-secret-0123456789abcdef' })
        .website,
    ).toEqual({ secret: 'local-website-secret-0123456789abcdef' });
    expect(() => parseConfig({ ...REQUIRED, API_WEBSITE_SECRET: 'short' })).toThrow(
      /API_WEBSITE_SECRET: must be at least 32 characters/,
    );
  });

  it.each([
    ['ADMIN_ORIGIN', 'https://admin.zappyo.games/'],
    ['WEB_ORIGIN', 'zappyo.games'],
    ['ENCRYPTION_KEY', 'too-short'],
    ['ENCRYPTION_KEYS_PREVIOUS', 'no-version-here'],
    ['ENCRYPTION_KEY_VERSION', '0'],
    ['STORAGE_FORCE_PATH_STYLE', 'yes'],
    ['STORAGE_MEDIA_PUBLIC_BASE_URL', 'assets.zappyo.games'],
  ])('refuses a bad %s', (variable, value) => {
    expect(() => parseConfig({ ...REQUIRED, [variable]: value })).toThrow(new RegExp(variable));
  });

  it('names app and storage problems together, without the secret value', () => {
    const run = (): unknown =>
      parseConfig({
        ...REQUIRED,
        API_PORT: 'four thousand',
        STORAGE_REGION: '',
        STORAGE_ENDPOINT: 'not a url secret',
      });
    expect(run).toThrow(ConfigError);
    expect(run).toThrow(/API_PORT[\s\S]*STORAGE_ENDPOINT[\s\S]*STORAGE_REGION: is required/);
    expect(run).not.toThrow(/not a url secret/);
  });

  it('names a bad error tracker setting without its value', () => {
    const run = (): unknown =>
      parseConfig({ ...REQUIRED, SENTRY_DSN: 'https://public:private-key@sentry.example/1' });

    expect(run).toThrow(/SENTRY_DSN/);
    expect(run).not.toThrow(/private-key/);
  });

  it('names a variable with the wrong type', () => {
    expect(() => parseConfig({ ...REQUIRED, API_PORT: 'four thousand' })).toThrow(/API_PORT/);
  });

  it('names every wrong variable at once', () => {
    const error: unknown = (() => {
      try {
        parseConfig({ ...REQUIRED, NODE_ENV: 'staging', API_TRUSTED_PROXIES: 'not-an-ip' });
      } catch (caught) {
        return caught;
      }
      return null;
    })();

    expect(error).toBeInstanceOf(ConfigError);
    expect(error).toMatchObject({ variables: ['NODE_ENV', 'API_TRUSTED_PROXIES'] });
  });

  it.each(['10.0.0.0/33', '::1/129', '1.2.3'])('refuses the proxy entry %j', (entry) => {
    expect(() => parseConfig({ ...REQUIRED, API_TRUSTED_PROXIES: entry })).toThrow(
      /API_TRUSTED_PROXIES/,
    );
  });
});
