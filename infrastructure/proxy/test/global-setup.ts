/**
 * Runs once before the proxy integration tests: hands the storage variables and the internal secret from
 * the environment (or `.env`) to the tests (`inject('proxyTestEnv')`), and the optional address of a
 * published header-sample build (`GAME_HEADERS_TEST_BASE_URL`, see game-headers.integration.test.ts) and the
 * address to reach it through (`GAME_HEADERS_TEST_CONNECT_TO`).
 */
import { existsSync } from 'node:fs';
import path from 'node:path';

import { STORAGE_ENV_NAMES } from '@zappyo/storage';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    proxyTestEnv: Record<string, string>;
    /** Set to check a published copy of game-header-samples.zip instead of the local proxy (P2-PL-04). */
    gameHeadersBaseUrl: string | undefined;
    /** `<address>:<port>` to connect to instead of the base URL's host (the production-stack check). */
    gameHeadersConnectTo: string | undefined;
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
  const baseUrl = process.env.GAME_HEADERS_TEST_BASE_URL;
  provide('gameHeadersBaseUrl', baseUrl === undefined || baseUrl === '' ? undefined : baseUrl);
  const connectTo = process.env.GAME_HEADERS_TEST_CONNECT_TO;
  provide(
    'gameHeadersConnectTo',
    connectTo === undefined || connectTo === '' ? undefined : connectTo,
  );
}
