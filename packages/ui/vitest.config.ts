/** Unit tests for tokens and component tests (jsdom) for packages/ui. */
import react from '@vitejs/plugin-react';
import { baseUnitTestConfig } from '@zappyo/config/vitest';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  ...baseUnitTestConfig,
  plugins: [react()],
  test: {
    ...baseUnitTestConfig.test,
    environment: 'jsdom',
    setupFiles: ['test/setup.ts'],
  },
});
