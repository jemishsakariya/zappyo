import { baseUnitTestConfig } from '@zappyo/config/vitest';
import { defineConfig, mergeConfig } from 'vitest/config';

/** The unit tests of the helpers; the outside checks themselves are `*.outside.test.ts` (vitest.config.ts). */
export default mergeConfig(
  baseUnitTestConfig,
  defineConfig({ test: { exclude: ['**/node_modules/**', 'src/**/*.outside.test.ts'] } }),
);
