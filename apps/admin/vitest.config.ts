/**
 * Unit and component tests for the admin panel (kyp/adminpanel/testing.md). Component tests run in jsdom.
 * Playwright tests live in `tests/` and are named `*.spec.ts`; Vitest never runs them.
 */
import path from 'node:path';

import react from '@vitejs/plugin-react';
import { baseUnitTestConfig } from '@zappyo/config/vitest';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  ...baseUnitTestConfig,
  plugins: [react()],
  resolve: {
    ...baseUnitTestConfig.resolve,
    alias: {
      '@': import.meta.dirname,
      'server-only': path.join(import.meta.dirname, 'test/empty-module.ts'),
    },
  },
  test: {
    ...baseUnitTestConfig.test,
    include: ['**/*.test.{ts,tsx}'],
    exclude: ['**/node_modules/**', '.next/**', 'tests/**'],
    environment: 'jsdom',
    setupFiles: ['test/setup.ts'],
  },
});
