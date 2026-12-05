/**
 * Runs once before the database package's integration tests: rebuilds the test database from the
 * migrations and hands its URL to the tests (`inject('databaseTemplateUrl')`).
 */
import { existsSync } from 'node:fs';
import path from 'node:path';

import type { TestProject } from 'vitest/node';

import { prepareTemplateDatabase } from '../src/testing/index.js';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseTemplateUrl: string;
  }
}

export async function setup({ provide }: TestProject): Promise<void> {
  const envFile = path.resolve(import.meta.dirname, '../../../.env');
  if (process.env.DATABASE_TEST_URL === undefined && existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
  const url = process.env.DATABASE_TEST_URL;
  if (url === undefined) {
    throw new Error(
      'DATABASE_TEST_URL is not set. Copy .env.example to .env (kyp/getting-started.md).',
    );
  }
  provide('databaseTemplateUrl', await prepareTemplateDatabase(url, 'database'));
}
