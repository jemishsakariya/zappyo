import { baseIntegrationTestConfig } from '@zappyo/config/vitest';
import { defineConfig, mergeConfig } from 'vitest/config';

export default mergeConfig(
  baseIntegrationTestConfig,
  defineConfig({ test: { globalSetup: ['test/global-setup.ts'] } }),
);
