/**
 * Runs once before the worker integration tests: rebuilds the test database from the migrations and hands
 * its URL to the test files (`inject('databaseTemplateUrl')`), which copy it into private databases.
 * Also hands over the Redis URL (`inject('redisUrl')`), each test file using its own key scope, and the
 * local Garage settings (`inject('storageEnv')`), the ClamAV address (`inject('clamav')`) and the mail
 * catcher (`inject('mailpit')`), and this process's environment for a test that starts the real API
 * (`inject('processEnvironment')`, `test/helpers/api-server.ts`).
 */
import { existsSync } from 'node:fs';
import path from 'node:path';

import { prepareTemplateDatabase } from '@zappyo/database/testing';
import { STORAGE_ENV_NAMES } from '@zappyo/storage';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseTemplateUrl: string;
    redisUrl: string;
    /** The `STORAGE_*` and `GAME_DOMAIN*` values of the local Garage. */
    storageEnv: Record<string, string>;
    /** The local ClamAV daemon (`CLAMAV_HOST`, `CLAMAV_PORT`). */
    clamav: { host: string; port: number };
    /** The local mail catcher: its SMTP server and its web API (`SMTP_HOST`, `SMTP_PORT`, `MAILPIT_URL`). */
    mailpit: { smtpHost: string; smtpPort: number; apiUrl: string };
    /** Every variable of this process (the root .env included), for a child process to start from. */
    processEnvironment: Record<string, string>;
  }
}

/** An environment variable, with an empty value read as not set. */
function valueOf(name: string): string | undefined {
  const value = process.env[name];
  return value === undefined || value === '' ? undefined : value;
}

export async function setup({ provide }: TestProject): Promise<void> {
  const envFile = path.resolve(import.meta.dirname, '../../../.env');
  if (process.env.DATABASE_TEST_URL === undefined && existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
  const url = process.env.DATABASE_TEST_URL;
  const redisUrl = process.env.REDIS_URL;
  if (url === undefined || redisUrl === undefined) {
    throw new Error(
      'DATABASE_TEST_URL and REDIS_URL must be set. Copy .env.example to .env (kyp/getting-started.md).',
    );
  }
  provide('redisUrl', redisUrl);
  const storageEnv: Record<string, string> = {};
  for (const name of STORAGE_ENV_NAMES) {
    const value = process.env[name];
    if (value !== undefined) {
      storageEnv[name] = value;
    }
  }
  provide('storageEnv', storageEnv);
  provide('clamav', {
    host: process.env.CLAMAV_HOST ?? 'localhost',
    port: Number(process.env.CLAMAV_PORT ?? '3310'),
  });
  provide('mailpit', {
    // An older .env has these empty (emails to the log): the tests still use the local Mailpit.
    smtpHost: valueOf('SMTP_HOST') ?? '127.0.0.1',
    smtpPort: Number(valueOf('SMTP_PORT') ?? '1025'),
    apiUrl: valueOf('MAILPIT_URL') ?? 'http://127.0.0.1:8025',
  });
  provide(
    'processEnvironment',
    Object.fromEntries(
      Object.entries(process.env).flatMap(([name, value]) =>
        value === undefined ? [] : [[name, value]],
      ),
    ),
  );
  provide('databaseTemplateUrl', await prepareTemplateDatabase(url, 'worker'));
}
