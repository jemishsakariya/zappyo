import { defineConfig } from 'vitest/config';

/**
 * The outside-access checks (P8-BE-03): `*.outside.test.ts`, run one file after another against the stack
 * the environment names (src/config/target.ts). Never part of the unit or integration runs: they need a
 * running stack and are started on purpose (`pnpm prod:check`, or by hand against staging).
 */
export default defineConfig({
  test: {
    include: ['src/**/*.outside.test.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
