/**
 * Coverage of the player core (kyp/testing.md section 10). The player states, the pre-load checks, the frame
 * builder, the host messaging, the adapters and the registry decide what a visitor sees, when a game is
 * removed and what a game may do, so every line and branch of them must be covered. Run with `pnpm test:coverage`; CI runs it.
 */
import { baseUnitTestConfig, coverageOptions } from '@zappyo/config/vitest';
import { defineConfig, mergeConfig } from 'vitest/config';

export default mergeConfig(
  baseUnitTestConfig,
  defineConfig({
    test: {
      coverage: coverageOptions({
        'src/player/player-machine.ts': { lines: 100, branches: 100 },
        'src/checks/**': { lines: 100, branches: 100 },
        'src/frame/**': { lines: 100, branches: 100 },
        'src/messaging/**': { lines: 100, branches: 100 },
        'src/adapters/**': { lines: 100, branches: 100 },
        'src/registry.ts': { lines: 100, branches: 100 },
      }),
    },
  }),
);
