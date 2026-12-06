/**
 * Coverage of the player core (kyp/testing.md section 10). The player states decide what a visitor sees and
 * when a game is removed, so every line and branch of the state machine must be covered. Run with
 * `pnpm test:coverage`; CI runs it.
 */
import { baseUnitTestConfig, coverageOptions } from '@zappyo/config/vitest';
import { defineConfig, mergeConfig } from 'vitest/config';

export default mergeConfig(
  baseUnitTestConfig,
  defineConfig({
    test: {
      coverage: coverageOptions({ 'src/player/player-machine.ts': { lines: 100, branches: 100 } }),
    },
  }),
);
