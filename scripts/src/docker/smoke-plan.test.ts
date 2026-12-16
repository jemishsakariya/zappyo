import { describe, expect, it } from 'vitest';

import {
  containerEnvironment,
  containerNameOf,
  SMOKE_APPS,
  variableNamesOf,
} from './smoke-plan.js';

const EXAMPLE = `
# A comment
NODE_ENV=development
API_PORT=4000
DATABASE_URL=postgresql://zappyo:zappyo-local@localhost:5432/zappyo
DATABASE_TEST_URL=postgresql://zappyo:zappyo-local@localhost:5432/zappyo_test
REDIS_URL=redis://localhost:6379
STORAGE_ENDPOINT=http://localhost:3900
API_INTERNAL_URL=http://localhost:4000
SMTP_HOST=
CLAMAV_HOST=localhost
MAILPIT_URL=http://127.0.0.1:8025
`;

describe('variableNamesOf', () => {
  it('reads the names of the NAME=value lines only', () => {
    expect([...variableNamesOf(EXAMPLE)]).toEqual([
      'NODE_ENV',
      'API_PORT',
      'DATABASE_URL',
      'DATABASE_TEST_URL',
      'REDIS_URL',
      'STORAGE_ENDPOINT',
      'API_INTERNAL_URL',
      'SMTP_HOST',
      'CLAMAV_HOST',
      'MAILPIT_URL',
    ]);
  });
});

describe('containerEnvironment', () => {
  const values = {
    NODE_ENV: 'development',
    API_PORT: '4000',
    DATABASE_URL: 'postgresql://zappyo:zappyo-local@localhost:5432/zappyo',
    DATABASE_TEST_URL: 'postgresql://zappyo:zappyo-local@localhost:5432/zappyo_test',
    REDIS_URL: 'redis://localhost:6379',
    STORAGE_ENDPOINT: 'http://localhost:3900',
    API_INTERNAL_URL: 'http://localhost:4000',
    SMTP_HOST: '',
    CLAMAV_HOST: 'localhost',
    PATH: '/usr/bin',
    HTTPS_PROXY: 'http://127.0.0.1:1234',
    DOCKER_BUILD_EXTRA_CA: '/tmp/ca.crt',
    MAILPIT_URL: 'http://127.0.0.1:8025',
  };

  it('moves the service addresses to the Compose service names and keeps the credentials', () => {
    const env = containerEnvironment(values, variableNamesOf(EXAMPLE));
    expect(env.DATABASE_URL).toBe('postgresql://zappyo:zappyo-local@postgres:5432/zappyo');
    expect(env.REDIS_URL).toBe('redis://redis:6379');
    expect(env.STORAGE_ENDPOINT).toBe('http://garage:3900');
    expect(env.API_INTERNAL_URL).toBe('http://zappyo-smoke-api:4000');
    expect(env.API_PORT).toBe('4000');
    expect(env.SMTP_HOST).toBe('');
    expect(env.CLAMAV_HOST).toBe('clamav');
  });

  it('sends a local mail server to the Mailpit service and keeps a real one', () => {
    const known = variableNamesOf(EXAMPLE);
    expect(containerEnvironment({ ...values, SMTP_HOST: '127.0.0.1' }, known).SMTP_HOST).toBe(
      'mailpit',
    );
    expect(containerEnvironment({ ...values, SMTP_HOST: 'smtp.gmail.com' }, known).SMTP_HOST).toBe(
      'smtp.gmail.com',
    );
  });

  it('keeps a ClamAV host that is not this machine', () => {
    const env = containerEnvironment(
      { ...values, CLAMAV_HOST: 'scanner.internal' },
      variableNamesOf(EXAMPLE),
    );
    expect(env.CLAMAV_HOST).toBe('scanner.internal');
  });

  it('passes only the app variables: no machine paths, proxies or test database', () => {
    const env = containerEnvironment(values, variableNamesOf(EXAMPLE));
    for (const name of [
      'PATH',
      'HTTPS_PROXY',
      'DOCKER_BUILD_EXTRA_CA',
      'DATABASE_TEST_URL',
      'MAILPIT_URL',
    ]) {
      expect(env).not.toHaveProperty(name);
    }
    // Local runs keep development: production settings need HTTPS origins and a mail server.
    expect(env.NODE_ENV).toBe('development');
  });

  it('leaves an address that is not on this machine alone', () => {
    const env = containerEnvironment(
      { ...values, REDIS_URL: 'rediss://cache.example.net:6380' },
      variableNamesOf(EXAMPLE),
    );
    expect(env.REDIS_URL).toBe('rediss://cache.example.net:6380');
  });
});

describe('SMOKE_APPS', () => {
  it('covers the four images with distinct container names', () => {
    expect(SMOKE_APPS.map((app) => app.name)).toEqual(['api', 'worker', 'web', 'admin']);
    expect(new Set(SMOKE_APPS.map((app) => containerNameOf(app.name))).size).toBe(4);
  });
});
