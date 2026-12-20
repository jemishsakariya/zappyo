/**
 * P8-BE-17 (decision BE-0044): in docker-compose.prod.yml the API and the worker connect as the app role
 * `zappyo_app`, which cannot change the schema; only the migrate step and the backup use the owner `zappyo`.
 * The check stacks (prod:check, release-stack, backup:check) run the same file and must not undo that.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { APP_DATABASE_ROLE } from '@zappyo/database';
import { describe, expect, it } from 'vitest';

import { checkEnvironment } from './plan.js';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const PRODUCTION_FILE = 'docker-compose.prod.yml';
const CHECK_OVERLAYS = [
  'infrastructure/production/check/compose.check.yml',
  'infrastructure/production/check/compose.check-players.yml',
  'infrastructure/production/check/compose.e2e.yml',
  'infrastructure/backup/check/compose.backup-check.yml',
];

function read(file: string): string {
  return readFileSync(path.join(ROOT, file), 'utf8');
}

/** The lines of one service's block in a Compose file (two-space indented service names). */
function serviceBlock(file: string, service: string): string {
  const text = read(file);
  const start = text.indexOf(`\n  ${service}:\n`);
  if (start === -1) {
    return '';
  }
  const rest = text.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z-]+:\n|\n[a-z]+:/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

/** The services of a Compose file's `services:` section. */
function servicesOf(file: string): string[] {
  const text = read(file);
  const section = text.slice(text.indexOf('\nservices:\n'));
  const end = section.slice(1).search(/\n[a-z]+:/);
  const body = end === -1 ? section : section.slice(0, end + 1);
  return [...body.matchAll(/^ {2}([a-z-]+):$/gm)].map((match) => match[1] ?? '');
}

/** The user of a service's DATABASE_URL, or undefined when it has none. */
function databaseUserOf(service: string): string | undefined {
  return /DATABASE_URL: postgresql:\/\/([a-z_]+):/.exec(
    serviceBlock(PRODUCTION_FILE, service),
  )?.[1];
}

describe('the database users of docker-compose.prod.yml', () => {
  it('connects the API and the worker as the app role, with its own password', () => {
    for (const service of ['api', 'worker']) {
      expect(databaseUserOf(service)).toBe(APP_DATABASE_ROLE);
      expect(serviceBlock(PRODUCTION_FILE, service)).toContain(
        `DATABASE_URL: postgresql://${APP_DATABASE_ROLE}:\${POSTGRES_APP_PASSWORD:?}@postgres:5432/zappyo`,
      );
    }
  });

  it('connects the migrate step as the owner and gives it the app password to set', () => {
    const migrate = serviceBlock(PRODUCTION_FILE, 'migrate');

    expect(databaseUserOf('migrate')).toBe('zappyo');
    expect(migrate).toContain(
      'DATABASE_URL: postgresql://zappyo:${POSTGRES_PASSWORD:?}@postgres:5432/zappyo',
    );
    expect(migrate).toContain('POSTGRES_APP_PASSWORD: ${POSTGRES_APP_PASSWORD:?}');
  });

  it('gives the owner password only to PostgreSQL, the migrate step and the backup', () => {
    const withOwnerPassword = servicesOf(PRODUCTION_FILE).filter((service) =>
      serviceBlock(PRODUCTION_FILE, service).includes('${POSTGRES_PASSWORD'),
    );

    expect(withOwnerPassword.sort()).toEqual(['backup', 'migrate', 'postgres']);
    expect(serviceBlock(PRODUCTION_FILE, 'backup')).toContain('PGUSER: zappyo');
  });

  it('gives the app password only to the API, the worker and the migrate step', () => {
    const withAppPassword = servicesOf(PRODUCTION_FILE).filter((service) =>
      serviceBlock(PRODUCTION_FILE, service).includes('${POSTGRES_APP_PASSWORD'),
    );

    expect(withAppPassword.sort()).toEqual(['api', 'migrate', 'worker']);
  });

  it('is not changed by the check stacks, which run the same file', () => {
    for (const overlay of CHECK_OVERLAYS) {
      const text = read(overlay);

      expect(text).not.toContain('DATABASE_URL');
      expect(text).not.toMatch(/\bPOSTGRES_(USER|PASSWORD|APP_PASSWORD)\b/);
    }
  });

  it('gets two different, URL-safe passwords in the check environment', () => {
    const environment = checkEnvironment({ httpPort: 1, httpsPort: 2, tlsDirectory: '/x' });

    expect(environment.POSTGRES_APP_PASSWORD).toMatch(/^[A-Za-z0-9._~-]{24,}$/);
    expect(environment.POSTGRES_APP_PASSWORD).not.toBe(environment.POSTGRES_PASSWORD);
  });
});
