/**
 * Coverage of the Game SDK (kyp/testing.md section 10). Message validation is security-critical, so every
 * line and branch of `messages.ts` must be covered; so must the SDK every game runs (`sdk.ts`). Run with
 * `pnpm test:coverage`; CI runs it.
 */
import { baseUnitTestConfig, coverageOptions } from '@zappyo/config/vitest';
import { defineConfig, mergeConfig } from 'vitest/config';

export default mergeConfig(
  baseUnitTestConfig,
  defineConfig({
    test: {
      coverage: coverageOptions({
        'src/messages.ts': { lines: 100, branches: 100 },
        'src/sdk.ts': { lines: 100, branches: 100 },
      }),
    },
  }),
);
