/**
 * Runs once before the worker integration tests: rebuilds the test database from the migrations and hands
 * its URL to the test files (`inject('databaseTemplateUrl')`), which copy it into private databases.
 * Also hands over the Redis URL (`inject('redisUrl')`); each test file uses its own key scope.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';

import { prepareTemplateDatabase } from '@zappyo/database/testing';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseTemplateUrl: string;
    redisUrl: string;
  }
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
  provide('databaseTemplateUrl', await prepareTemplateDatabase(url, 'worker'));
}
