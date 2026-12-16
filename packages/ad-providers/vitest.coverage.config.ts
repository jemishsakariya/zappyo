/**
 * Coverage of the ad providers (kyp/testing.md section 10). The registry and the adapters decide whether a
 * provider's code loads and what a game is told, so they must be fully tested. Run with
 * `pnpm test:coverage`.
 */
import { coverageOptions } from '@zappyo/config/vitest';
import { defineConfig, mergeConfig } from 'vitest/config';

import unitTestConfig from './vitest.config.js';

export default mergeConfig(
  unitTestConfig,
  defineConfig({ test: { coverage: coverageOptions({ 'src/**': { lines: 95, branches: 90 } }) } }),
);
