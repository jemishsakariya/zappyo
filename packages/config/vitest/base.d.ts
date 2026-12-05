import type { ViteUserConfig } from 'vitest/config';

/** The export condition that points at a package's TypeScript source (decision 0017). */
export declare const SOURCE_CONDITION: '@zappyo/source';
export declare const unitTestInclude: string[];
export declare const integrationTestInclude: string[];
/** Vitest options for unit tests: integration tests are left out. */
export declare const baseUnitTestConfig: ViteUserConfig;
/** Vitest options for integration tests against real PostgreSQL, Redis and Garage. */
export declare const baseIntegrationTestConfig: ViteUserConfig;
