/**
 * Runs once before the proxy integration tests: hands the storage variables and the internal secret from
 * the environment (or `.env`) to the tests (`inject('proxyTestEnv')`).
 */
import { existsSync } from 'node:fs';
import path from 'node:path';

import { STORAGE_ENV_NAMES } from '@zappyo/storage';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    proxyTestEnv: Record<string, string>;
  }
}

export function setup({ provide }: TestProject): void {
  const envFile = path.resolve(import.meta.dirname, '../../../.env');
  if (process.env.STORAGE_ENDPOINT === undefined && existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
  const proxyTestEnv: Record<string, string> = {};
  for (const name of [...STORAGE_ENV_NAMES, 'API_INTERNAL_SECRET']) {
    const value = process.env[name];
    if (value !== undefined) {
      proxyTestEnv[name] = value;
    }
  }
  provide('proxyTestEnv', proxyTestEnv);
}
