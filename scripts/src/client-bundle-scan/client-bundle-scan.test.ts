import { describe, expect, it } from 'vitest';

import { isSecretName, scanClientBundle, type ClientFile } from './client-bundle-scan.js';

const CLEAN: ClientFile = {
  path: 'chunks/app.js',
  text: 'self.TURBOPACK=[];const e="/api/v1/games";console.info(process.env.NODE_ENV);',
};

const ENVIRONMENT = {
  REVALIDATE_SECRET: 'a-long-revalidate-secret-value',
  HASH_KEY: 'c2VjcmV0LWhhc2gta2V5LXZhbHVl',
  DATABASE_URL: 'postgresql://zappyo:zappyo@localhost:5432/zappyo',
  BOT_CHECK_SITE_KEY: '1x00000000000000000000AA',
  ENCRYPTION_KEY_VERSION: '1',
  WEB_ORIGIN: 'http://localhost:3000',
};

function fileWith(text: string, path = 'chunks/leak.js'): ClientFile {
  return { path, text };
}

describe('isSecretName', () => {
  it('treats keys, secrets, tokens, passwords and service addresses as secret', () => {
    for (const name of [
      'REVALIDATE_SECRET',
      'API_INTERNAL_SECRET',
      'BOT_CHECK_SECRET_KEY',
      'SMTP_PASSWORD',
      'GARAGE_ADMIN_TOKEN',
      'ENCRYPTION_KEY',
      'ENCRYPTION_KEYS_PREVIOUS',
      'HASH_KEY',
      'STORAGE_ACCESS_KEY_ID',
      'DATABASE_URL',
      'DATABASE_TEST_URL',
      'REDIS_URL',
    ]) {
      expect(isSecretName(name), name).toBe(true);
    }
  });

  it('leaves public and ordinary settings alone', () => {
    for (const name of [
      'BOT_CHECK_SITE_KEY',
      'ENCRYPTION_KEY_VERSION',
      'WEB_ORIGIN',
      'SENTRY_DSN',
      'NODE_ENV',
    ]) {
      expect(isSecretName(name), name).toBe(false);
    }
  });
});

describe('scanClientBundle', () => {
  it('passes a clean bundle, with public values and short settings in it', () => {
    const publicValues = fileWith(`const k="${ENVIRONMENT.BOT_CHECK_SITE_KEY}";const v="1";`);
    expect(scanClientBundle([CLEAN, publicValues], ENVIRONMENT)).toEqual([]);
  });

  it('finds the value of a secret variable, and its name', () => {
    expect(
      scanClientBundle(
        [fileWith(`const s="${ENVIRONMENT.REVALIDATE_SECRET}";`), fileWith('e.HASH_KEY')],
        ENVIRONMENT,
      ),
    ).toEqual([
      'chunks/leak.js: holds the value of REVALIDATE_SECRET',
      'chunks/leak.js: names HASH_KEY (server configuration in the browser)',
    ]);
  });

  it('finds values that look secret whatever their name', () => {
    const findings = scanClientBundle(
      [
        fileWith('"-----BEGIN RSA PRIVATE KEY-----\\nMIIE"'),
        fileWith('"postgres://admin:hunter22@db.internal/zappyo"'),
        fileWith('"redis://:s3cret@cache:6379"'),
        fileWith('"AKIAABCDEFGHIJKLMNOP"'),
        fileWith('"GK0123456789abcdef01234567"'),
        fileWith(`"ghp_${'a'.repeat(36)}"`),
      ],
      {},
    );
    expect(findings).toEqual([
      'chunks/leak.js: holds a private key',
      'chunks/leak.js: holds a database address with a password',
      'chunks/leak.js: holds a Redis address with a password',
      'chunks/leak.js: holds an AWS access key id',
      'chunks/leak.js: holds a Garage access key id',
      'chunks/leak.js: holds a GitHub token',
    ]);
  });

  it('finds server-only code and source maps', () => {
    expect(
      scanClientBundle(
        [
          fileWith(
            'throw Error("This module cannot be imported from a Client Component module. It should only be used from a Server Component.")',
          ),
          fileWith('var a=1;\n//# sourceMappingURL=app.js.map', 'chunks/app.js'),
          fileWith('{"version":3}', 'chunks/app.js.map'),
        ],
        {},
      ),
    ).toEqual([
      'chunks/leak.js: holds a server-only module',
      'chunks/app.js: points to a source map',
      'chunks/app.js.map: a source map is served',
    ]);
  });
});
