import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { checkEnvironment, composeArguments, envFileText, hostsOf } from './plan.js';
import { originAltNames } from './tls.js';

const ROOT = path.resolve(import.meta.dirname, '../../..');

/** The `${NAME:?}` variables docker-compose.prod.yml cannot start without. */
function requiredComposeVariables(): Set<string> {
  const compose = readFileSync(path.join(ROOT, 'docker-compose.prod.yml'), 'utf8');
  return new Set([...compose.matchAll(/\$\{([A-Z0-9_]+):\?/g)].map((match) => match[1] ?? ''));
}

describe('checkEnvironment', () => {
  const environment = checkEnvironment({
    httpPort: 18080,
    httpsPort: 18443,
    tlsDirectory: '/tmp/check/tls',
  });

  it('sets every variable the production compose file requires', () => {
    const missing = [...requiredComposeVariables()].filter((name) => !(name in environment));

    expect(missing).toEqual([]);
  });

  it('sets every variable of the production example file except the optional ones', () => {
    const example = readFileSync(
      path.join(ROOT, 'infrastructure/production/production.env.example'),
      'utf8',
    );
    const required = [...example.matchAll(/^([A-Z0-9_]+)=$/gm)].map((match) => match[1] ?? '');
    const optional = new Set([
      'ENCRYPTION_KEYS_PREVIOUS',
      'SMTP_USER',
      'SMTP_PASSWORD',
      'SEED_ADMIN_EMAIL',
      'SENTRY_DSN',
      'CLOUDFLARE_ZONE_ID',
      'CLOUDFLARE_PURGE_TOKEN',
      // Read only by the backup service, which the check does not run (pnpm backup:check does).
      'BACKUP_AGE_RECIPIENTS',
      'BACKUP_S3_ENDPOINT',
      'BACKUP_S3_BUCKET',
      'BACKUP_S3_ACCESS_KEY_ID',
      'BACKUP_S3_SECRET_ACCESS_KEY',
    ]);

    expect(required.filter((name) => !optional.has(name) && !(name in environment))).toEqual([]);
  });

  it('publishes on this machine only, with fresh secrets each run', () => {
    const again = checkEnvironment({ httpPort: 1, httpsPort: 2, tlsDirectory: '/x' });

    expect(environment.ZAPPYO_PUBLISH_ADDRESS).toBe('127.0.0.1');
    expect(environment.ZAPPYO_HTTPS_PORT).toBe('18443');
    expect(environment.POSTGRES_PASSWORD).not.toBe(again.POSTGRES_PASSWORD);
    expect(environment.STORAGE_API_ACCESS_KEY_ID).toMatch(/^GK[0-9a-f]{24}$/);
    expect(environment.STORAGE_WORKER_SECRET_ACCESS_KEY).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('envFileText', () => {
  it('writes NAME=value lines', () => {
    expect(envFileText({ A: '1', B: 'two words' })).toBe('A=1\nB=two words\n');
  });

  it('refuses a value an environment file would change', () => {
    expect(() => envFileText({ A: 'x$y' })).toThrow(/A holds/);
    expect(() => envFileText({ A: 'x\ny' })).toThrow(/A holds/);
  });
});

describe('composeArguments', () => {
  it('adds the players override only when asked', () => {
    expect(composeArguments({ envFile: '/e' }).join(' ')).not.toContain('check-players');
    expect(composeArguments({ envFile: '/e', withPlayers: true }).join(' ')).toContain(
      'compose.check-players.yml',
    );
  });
});

describe('hostsOf (decision 0039)', () => {
  it('names every production host one label under the domain, games included', () => {
    expect(hostsOf('zappyo.games')).toEqual({
      web: 'zappyo.games',
      www: 'www.zappyo.games',
      admin: 'admin.zappyo.games',
      assets: 'assets.zappyo.games',
      uploads: 'uploads.zappyo.games',
      gameDomain: 'zappyo.games',
    });
  });

  it('names the staging hosts with their own site host and prefix, still one label deep', () => {
    expect(
      hostsOf('zappyo.games', { siteHost: 'staging.zappyo.games', hostPrefix: 'staging-' }),
    ).toEqual({
      web: 'staging.zappyo.games',
      www: 'staging-www.zappyo.games',
      admin: 'staging-admin.zappyo.games',
      assets: 'staging-assets.zappyo.games',
      uploads: 'staging-uploads.zappyo.games',
      gameDomain: 'zappyo.games',
    });
  });
});

describe('originAltNames', () => {
  it("covers the domain and one wildcard level only, like Cloudflare's free Universal certificate", () => {
    expect(originAltNames('zappyo.test')).toBe('subjectAltName=DNS:zappyo.test,DNS:*.zappyo.test');
  });
});
