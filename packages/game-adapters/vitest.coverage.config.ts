/**
 * Coverage of the player core (kyp/testing.md section 10). The player states, the pre-load checks, the frame
 * builder, the host messaging, the adapters, the registry, in-game ads and the player controller decide what a visitor
 * sees, when a game is removed and what a game may do, so every line and branch of them must be covered.
 * Run with `pnpm test:coverage`; CI runs it.
 */
import { coverageOptions } from '@zappyo/config/vitest';
import { defineConfig, mergeConfig } from 'vitest/config';

import unitTestConfig from './vitest.config.js';

export default mergeConfig(
  unitTestConfig,
  defineConfig({
    test: {
      coverage: coverageOptions({
        'src/player/player-machine.ts': { lines: 100, branches: 100 },
        'src/player/player-controller.ts': { lines: 100, branches: 100 },
        'src/player/player-copy.ts': { lines: 100, branches: 100 },
        // The React layer: a few null checks only React's types need, and the never-painted `checking`.
        'src/player/*.tsx': { lines: 95, branches: 90 },
        'src/player/use-*.ts': { lines: 95, branches: 85 },
        'src/checks/**': { lines: 100, branches: 100 },
        'src/frame/**': { lines: 100, branches: 100 },
        'src/messaging/**': { lines: 100, branches: 100 },
        'src/adapters/**': { lines: 100, branches: 100 },
        'src/registry.ts': { lines: 100, branches: 100 },
        // In-game ads decide what a game may show and when the player pauses it (P5-FE-08, P5-FE-10).
        'src/ads/**': { lines: 100, branches: 100 },
      }),
    },
  }),
);
