/**
 * Coverage of the worker (kyp/testing.md section 10): unit and integration tests in one run, so code that only
 * integration tests reach is counted. Run with `pnpm test:coverage` (needs the Docker services); CI runs it.
 * The ZIP safety code (the archive check, extraction and the file check) has a 95% floor
 * (kyp/backend/testing.md section 5).
 */
import { allTestsInclude, baseIntegrationTestConfig, coverageOptions } from '@zappyo/config/vitest';
import { defineConfig, mergeConfig } from 'vitest/config';

export default mergeConfig(
  baseIntegrationTestConfig,
  defineConfig({
    test: {
      include: allTestsInclude,
      globalSetup: ['test/global-setup.ts'],
      coverage: coverageOptions({
        'src/game-processing/zip-safety/**': { lines: 95 },
        'src/game-processing/stages/extract.ts': { lines: 95 },
        'src/game-processing/stages/file-check.ts': { lines: 95 },
      }),
    },
  }),
);
