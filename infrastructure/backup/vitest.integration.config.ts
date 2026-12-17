import { baseIntegrationTestConfig } from '@zappyo/config/vitest';
import { defineConfig, mergeConfig } from 'vitest/config';

// The image is built once and each step runs a real container, so the hooks and steps get more time.
export default mergeConfig(
  baseIntegrationTestConfig,
  defineConfig({
    test: { globalSetup: ['test/global-setup.ts'], testTimeout: 180_000, hookTimeout: 900_000 },
  }),
);
