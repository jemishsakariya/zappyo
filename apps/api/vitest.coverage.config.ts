/**
 * Coverage of the API (kyp/testing.md section 10): unit and integration tests in one run, so code that only
 * integration tests reach is counted. Run with `pnpm test:coverage` (needs the Docker services); CI runs it.
 * Security-critical code (sign-in and sessions, the permission guard, CSRF, the crypto helpers, preview
 * tokens, the proxy's game checks, the safe fetch of external addresses and the rich-text sanitiser) has a
 * 95% floor (kyp/backend/testing.md section 5).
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
        'src/common/auth/**': { lines: 95 },
        'src/common/crypto/**': { lines: 95 },
        'src/modules/admin-auth/**': { lines: 95 },
        'src/modules/game-builds/preview-token.ts': { lines: 95 },
        'src/modules/game-builds/origin-check.*.ts': { lines: 95 },
        'src/modules/game-builds/game-document-headers.ts': { lines: 95 },
        'src/common/http/safe-fetch.ts': { lines: 95 },
        'src/common/html/**': { lines: 95 },
      }),
    },
  }),
);
