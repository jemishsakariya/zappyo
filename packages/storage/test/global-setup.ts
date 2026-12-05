/**
 * Runs once before the storage integration tests: hands the storage variables from the environment (or
 * `.env`) to the tests (`inject('storageEnv')`). Every test works under its own random prefix, so runs
 * never see each other's files.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';

import type { TestProject } from 'vitest/node';

import { STORAGE_ENV_NAMES } from '../src/config.js';

declare module 'vitest' {
  export interface ProvidedContext {
    storageEnv: Record<string, string>;
  }
}

export function setup({ provide }: TestProject): void {
  const envFile = path.resolve(import.meta.dirname, '../../../.env');
  if (process.env.STORAGE_ENDPOINT === undefined && existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
  const storageEnv: Record<string, string> = {};
  for (const name of STORAGE_ENV_NAMES) {
    const value = process.env[name];
    if (value !== undefined) {
      storageEnv[name] = value;
    }
  }
  provide('storageEnv', storageEnv);
}
