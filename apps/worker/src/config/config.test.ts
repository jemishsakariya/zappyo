import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { CLOUDFLARE_API_URL, ConfigError, DEFAULT_CONCURRENCY, parseConfig } from './config.js';

const REQUIRED = {
  DATABASE_URL: 'postgresql://zappyo:zappyo-local@localhost:5432/zappyo',
  REDIS_URL: 'redis://localhost:6379',
  STORAGE_ENDPOINT: 'http://localhost:3900',
  STORAGE_REGION: 'garage',
  STORAGE_ACCESS_KEY_ID: 'GK-test',
  STORAGE_SECRET_ACCESS_KEY: 'a-very-secret-value',
  STORAGE_FORCE_PATH_STYLE: 'true',
  STORAGE_MEDIA_PUBLIC_BASE_URL: 'http://localhost:8080',
  GAME_DOMAIN: 'games.localhost:8080',
  GAME_DOMAIN_PROTOCOL: 'http',
  CLAMAV_HOST: 'localhost',
  API_INTERNAL_URL: 'http://localhost:4000',
  API_INTERNAL_SECRET: 'worker-config-internal-secret-0123456789',
};

describe('worker config', () => {
  it('uses the documented defaults', () => {
    const config = parseConfig(REQUIRED);
    expect(config.concurrency).toEqual(DEFAULT_CONCURRENCY);
    expect(config.shutdownTimeoutMs).toBe(60_000);
    expect(config.environment).toBe('development');
    expect(config.status).toEqual({ port: 4002, host: '127.0.0.1' });
  });

  it('sends nothing to the error tracker without SENTRY_DSN, and names a bad one', () => {
    expect(parseConfig(REQUIRED).monitoring).toEqual({
      dsn: null,
      environment: 'development',
      release: null,
    });
    expect(
      parseConfig({
        ...REQUIRED,
        NODE_ENV: 'production',
        SMTP_HOST: 'smtp.example.com',
        EMAIL_FROM: 'Zappyo <no-reply@example.com>',
        WEB_INTERNAL_URL: 'http://web:3000',
        REVALIDATE_SECRET: 'worker-config-revalidate-secret-0123456789',
        SENTRY_DSN: 'https://public@o1.ingest.sentry.io/7',
        SENTRY_RELEASE: '4cfc7bb',
      }).monitoring,
    ).toEqual({
      dsn: 'https://public@o1.ingest.sentry.io/7',
      environment: 'production',
      release: '4cfc7bb',
    });
    expect(() => parseConfig({ ...REQUIRED, SENTRY_DSN: 'not a dsn' })).toThrow(/SENTRY_DSN/);
  });

  it('reads the operations health check settings, with defaults and optional paths', () => {
    expect(parseConfig(REQUIRED).operations).toEqual({
      dataVolumePath: null,
      backupMarkerPath: null,
      tlsCertificatePath: null,
      thresholds: {
        queueWaitingMax: 500,
        oldestWaitingMinutes: 15,
        failedJobsPerHour: 5,
        failedBuildsPerHour: 3,
        diskFreePercentMin: 10,
        backupMaxAgeHours: 26,
        certificateMinDays: 14,
        clamavSignaturesMaxAgeHours: 48,
      },
    });
    const configured = parseConfig({
      ...REQUIRED,
      OPERATIONS_DATA_VOLUME_PATH: '/srv/zappyo',
      OPERATIONS_BACKUP_MARKER_PATH: '/srv/zappyo/backups/last-success',
      OPERATIONS_TLS_CERTIFICATE_PATH: '',
      OPERATIONS_DISK_FREE_PERCENT_MIN: '20',
    }).operations;
    expect(configured.dataVolumePath).toBe('/srv/zappyo');
    expect(configured.backupMarkerPath).toBe('/srv/zappyo/backups/last-success');
    expect(configured.tlsCertificatePath).toBeNull();
    expect(configured.thresholds.diskFreePercentMin).toBe(20);
    expect(() =>
      parseConfig({ ...REQUIRED, OPERATIONS_DATA_VOLUME_PATH: 'relative/path' }),
    ).toThrow(/OPERATIONS_DATA_VOLUME_PATH: must be an absolute path/);
    expect(() => parseConfig({ ...REQUIRED, OPERATIONS_DISK_FREE_PERCENT_MIN: '0' })).toThrow(
      /OPERATIONS_DISK_FREE_PERCENT_MIN/,
    );
  });

  it('needs the ClamAV host; the port defaults to 3310', () => {
    expect(parseConfig(REQUIRED).clamav).toEqual({ host: 'localhost', port: 3310 });
    expect(parseConfig({ ...REQUIRED, CLAMAV_HOST: 'clamav', CLAMAV_PORT: '3311' }).clamav).toEqual(
      {
        host: 'clamav',
        port: 3311,
      },
    );
    const { CLAMAV_HOST: _host, ...withoutHost } = REQUIRED;
    expect(() => parseConfig(withoutHost)).toThrow(/CLAMAV_HOST: is required/);
  });

  it('needs the API address and the internal secret', () => {
    expect(parseConfig(REQUIRED).internalApi).toEqual({
      url: 'http://localhost:4000',
      secret: 'worker-config-internal-secret-0123456789',
    });
    const { API_INTERNAL_URL: _url, API_INTERNAL_SECRET: _secret, ...without } = REQUIRED;
    expect(() => parseConfig(without)).toThrow(/API_INTERNAL_URL: is required/);
    expect(() => parseConfig(without)).toThrow(/API_INTERNAL_SECRET: is required/);
    expect(() => parseConfig({ ...REQUIRED, API_INTERNAL_SECRET: 'short' })).toThrow(
      /API_INTERNAL_SECRET: must be at least 32 characters/,
    );
    for (const url of ['localhost:4000', 'ftp://localhost', 'http://localhost:4000/api']) {
      expect(() => parseConfig({ ...REQUIRED, API_INTERNAL_URL: url }), url).toThrow(
        /API_INTERNAL_URL: must be an http/,
      );
    }
  });

  it('puts build work folders in the system temp folder unless WORKER_TEMP_DIR is set', () => {
    expect(parseConfig(REQUIRED).tempDir).toBe(join(tmpdir(), 'zappyo-worker'));
    expect(parseConfig({ ...REQUIRED, WORKER_TEMP_DIR: '/srv/work' }).tempDir).toBe('/srv/work');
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

  it('reaches the website only when its address and the refresh secret are set, and needs it in production', () => {
    expect(parseConfig(REQUIRED).website).toBeNull();
    const secret = 'worker-config-revalidate-secret-0123456789';
    expect(
      parseConfig({
        ...REQUIRED,
        WEB_INTERNAL_URL: 'http://localhost:3000',
        REVALIDATE_SECRET: secret,
      }).website,
    ).toEqual({ url: 'http://localhost:3000', revalidateSecret: secret });
    expect(() => parseConfig({ ...REQUIRED, WEB_INTERNAL_URL: 'http://localhost:3000' })).toThrow(
      /REVALIDATE_SECRET: is required when WEB_INTERNAL_URL is set/,
    );
    expect(() =>
      parseConfig({
        ...REQUIRED,
        WEB_INTERNAL_URL: 'http://localhost:3000/path',
        REVALIDATE_SECRET: secret,
      }),
    ).toThrow(/WEB_INTERNAL_URL: must be an http/);
    expect(() =>
      parseConfig({
        ...REQUIRED,
        WEB_INTERNAL_URL: 'http://localhost:3000',
        REVALIDATE_SECRET: 'short',
      }),
    ).toThrow(/REVALIDATE_SECRET: must be at least 32 characters/);
    expect(() => parseConfig({ ...REQUIRED, NODE_ENV: 'production' })).toThrow(/WEB_INTERNAL_URL/);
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

  it('reads the storage settings, and names a missing one', () => {
    expect(parseConfig(REQUIRED).storage.buckets.media).toBe('zappyo-media');
    expect(() => parseConfig({ ...REQUIRED, STORAGE_ENDPOINT: undefined })).toThrow(
      /STORAGE_ENDPOINT/,
    );
  });

  it('purges the edge only with both Cloudflare settings, and never over plain HTTP in production', () => {
    const zoneId = '0123456789abcdef0123456789abcdef';
    const token = 'purge-token-0123456789abcdef';
    expect(parseConfig(REQUIRED).edgeCache).toBeNull();
    expect(
      parseConfig({ ...REQUIRED, CLOUDFLARE_ZONE_ID: '', CLOUDFLARE_PURGE_TOKEN: '' }).edgeCache,
    ).toBeNull();
    expect(
      parseConfig({ ...REQUIRED, CLOUDFLARE_ZONE_ID: zoneId, CLOUDFLARE_PURGE_TOKEN: token })
        .edgeCache,
    ).toEqual({
      apiUrl: CLOUDFLARE_API_URL,
      zoneId,
      token,
      gameDomain: 'games.localhost:8080',
    });
    expect(() => parseConfig({ ...REQUIRED, CLOUDFLARE_ZONE_ID: zoneId })).toThrow(
      /CLOUDFLARE_PURGE_TOKEN: is required with the other/,
    );
    expect(() => parseConfig({ ...REQUIRED, CLOUDFLARE_PURGE_TOKEN: token })).toThrow(
      /CLOUDFLARE_ZONE_ID: is required with the other/,
    );
    expect(() =>
      parseConfig({
        ...REQUIRED,
        CLOUDFLARE_ZONE_ID: 'zappyo.games',
        CLOUDFLARE_PURGE_TOKEN: token,
      }),
    ).toThrow(/CLOUDFLARE_ZONE_ID: must be a zone id/);
    expect(() =>
      parseConfig({
        ...REQUIRED,
        NODE_ENV: 'production',
        SMTP_HOST: 'smtp.example.com',
        EMAIL_FROM: 'Zappyo <no-reply@example.com>',
        WEB_INTERNAL_URL: 'http://web:3000',
        REVALIDATE_SECRET: 'worker-config-revalidate-secret-0123456789',
        CLOUDFLARE_API_URL: 'http://127.0.0.1:9999/client/v4',
      }),
    ).toThrow(/CLOUDFLARE_API_URL: must be an https/);
  });
});
