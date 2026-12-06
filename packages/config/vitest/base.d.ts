import type { ViteUserConfig } from 'vitest/config';

/** The export condition that points at a package's TypeScript source (decision 0017). */
export declare const SOURCE_CONDITION: '@zappyo/source';
export declare const unitTestInclude: string[];
export declare const integrationTestInclude: string[];
/** Vitest options for unit tests: integration tests are left out. */
export declare const baseUnitTestConfig: ViteUserConfig;
/** Vitest options for integration tests against real PostgreSQL, Redis and Garage. */
export declare const baseIntegrationTestConfig: ViteUserConfig;
/** Unit and integration tests in one run, so coverage counts code that only integration tests reach. */
export declare const allTestsInclude: string[];
/** Coverage settings: V8, the package's source, the 80% line floor plus any stricter floors. */
export declare function coverageOptions(
  stricterFloors?: Record<string, { lines: number; branches?: number }>,
): NonNullable<NonNullable<ViteUserConfig['test']>['coverage']>;
