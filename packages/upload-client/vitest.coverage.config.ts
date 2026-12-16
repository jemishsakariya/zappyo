/**
 * Coverage of the upload client package (kyp/testing.md section 10). Run with `pnpm test:coverage`; CI runs it.
 */
import { baseUnitTestConfig, coverageOptions } from '@zappyo/config/vitest';
import { defineConfig, mergeConfig } from 'vitest/config';

export default mergeConfig(
  baseUnitTestConfig,
  defineConfig({ test: { coverage: coverageOptions() } }),
);
