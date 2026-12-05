/**
 * The shared Vitest settings. Each package spreads these into its own vitest.config.ts.
 *
 * - `@zappyo/source` makes tests read other packages' TypeScript source, so no build is needed first
 *   (decision 0017).
 * - Unit tests are `*.test.ts(x)`; integration tests are `*.integration.test.ts` and run only through
 *   `test:integration` (kyp/testing.md section 2).
 */
export const SOURCE_CONDITION = '@zappyo/source';

export const unitTestInclude = ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'];
export const integrationTestInclude = [
  'src/**/*.integration.test.{ts,tsx}',
  'test/**/*.integration.test.{ts,tsx}',
];

/** Vitest options for unit tests: integration tests are left out. */
export const baseUnitTestConfig = {
  resolve: { conditions: [SOURCE_CONDITION] },
  ssr: { resolve: { conditions: [SOURCE_CONDITION] } },
  test: {
    include: unitTestInclude,
    exclude: ['**/node_modules/**', '**/dist/**', ...integrationTestInclude],
    restoreMocks: true,
  },
};

/** Vitest options for integration tests against real PostgreSQL, Redis and Garage. */
export const baseIntegrationTestConfig = {
  resolve: { conditions: [SOURCE_CONDITION] },
  ssr: { resolve: { conditions: [SOURCE_CONDITION] } },
  // Global setup files run in Vitest's own `__vitest__` environment; they read our packages' source too.
  environments: {
    __vitest__: { resolve: { conditions: [SOURCE_CONDITION], noExternal: [/^@zappyo\//] } },
  },
  test: {
    include: integrationTestInclude,
    exclude: ['**/node_modules/**', '**/dist/**'],
    restoreMocks: true,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
};

/** Unit and integration tests in one run, so coverage counts code that only integration tests reach. */
export const allTestsInclude = [...unitTestInclude, ...integrationTestInclude];

/**
 * Coverage settings (kyp/testing.md section 10): V8 coverage of the package's own source, with the 80%
 * line floor plus any stricter floors passed in (for example `{ 'src/common/crypto/**': { lines: 95 } }`).
 * Used by each package's `test:coverage` script; a floor that is not met fails the run.
 */
export function coverageOptions(stricterFloors = {}) {
  return {
    provider: 'v8',
    include: ['src/**/*.{ts,tsx}'],
    exclude: ['src/**/*.test.{ts,tsx}', 'src/main.ts', 'src/generated/**'],
    reporter: ['text-summary', 'text'],
    thresholds: { lines: 80, ...stricterFloors },
  };
}
