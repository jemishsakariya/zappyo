/**
 * The admin panel on the large catalogue (P8-AD-07, kyp/adminpanel/testing.md section 8): the same build
 * of the panel and the same API as the browser tests, but the API, and the test's own database reads, use
 * the scratch database `pnpm db:seed:large` writes (default `zappyo_perf`, or `LARGE_CATALOGUE_DATABASE`)
 * and a Redis database of their own (9), so neither the catalogue nor its cached reads mix with the
 * development data. Nothing here uploads, so the worker is not started. Run it with
 * `pnpm --filter @zappyo/admin test:large-catalogue`; it is never part of a pull-request run.
 */
import { defineConfig, devices } from '@playwright/test';

import base from './playwright.config';

/** The scratch database, on the server of DATABASE_URL (the base config has read the root .env). */
const databaseName = process.env.LARGE_CATALOGUE_DATABASE ?? 'zappyo_perf';
if (!/^zappyo_perf[a-z0-9_]*$/.test(databaseName)) {
  throw new Error('LARGE_CATALOGUE_DATABASE must name a scratch database: zappyo_perf…');
}
const developmentUrl = process.env.DATABASE_URL;
if (developmentUrl === undefined) {
  throw new Error('DATABASE_URL is not set (the root .env sets it).');
}
const scratchUrl = new URL(developmentUrl);
scratchUrl.pathname = `/${databaseName}`;
const redisUrl = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
redisUrl.pathname = '/9';
// The servers and the tests read these from the environment, which wins over the .env file.
process.env.DATABASE_URL = scratchUrl.toString();
process.env.REDIS_URL = redisUrl.toString();

const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const chromiumLaunch =
  chromiumPath === undefined ? {} : { launchOptions: { executablePath: chromiumPath } };
const servers = Array.isArray(base.webServer) ? base.webServer : [];

export default defineConfig({
  ...base,
  // One test at a time: the timings are not shared with other tests.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  projects: [
    {
      name: 'Large catalogue',
      testMatch: '**/*.perf.ts',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        ...chromiumLaunch,
      },
    },
  ],
  // The API and the panel; never a server already running, which would read another database.
  webServer: servers
    .filter((server) => server.cwd !== '../worker')
    .map((server) => ({ ...server, reuseExistingServer: false })),
});
