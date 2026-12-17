/**
 * Browser tests for the admin panel (kyp/adminpanel/testing.md). They run against a production build of the
 * admin panel, the real API and the worker. Every pull request runs Desktop Chromium; Firefox and WebKit run on the main
 * branch and before a release.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

import { defineConfig, devices } from '@playwright/test';

import {
  ADMIN_TEST_ORIGIN,
  ADMIN_TEST_PORT,
  API_TEST_PORT,
  API_TEST_URL,
  WORKER_TEST_PORT,
} from './tests/support/test-servers';

// The tests read the same root .env as the servers they start. Variables already set win. NODE_ENV is
// left out: `next build` refuses NODE_ENV=development.
const rootEnvFile = path.join(import.meta.dirname, '../../.env');
if (existsSync(rootEnvFile)) {
  for (const [name, value] of Object.entries(parseEnv(readFileSync(rootEnvFile, 'utf8')))) {
    if (name !== 'NODE_ENV' && process.env[name] === undefined && value !== undefined) {
      process.env[name] = value;
    }
  }
}

const isCi = process.env.CI === 'true';
/** A Chromium already on the machine (some sandboxes have one that does not match our Playwright version). */
const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const chromiumLaunch =
  chromiumPath === undefined ? {} : { launchOptions: { executablePath: chromiumPath } };
const desktop = { viewport: { width: 1440, height: 900 } };

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  reporter: isCi ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: ADMIN_TEST_ORIGIN,
    trace: 'off',
  },
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.01 },
  },
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{testFilePath}/{arg}{ext}',
  projects: [
    {
      name: 'Desktop Chromium',
      use: { ...devices['Desktop Chrome'], ...desktop, ...chromiumLaunch },
    },
    {
      name: 'Desktop Firefox',
      use: { ...devices['Desktop Firefox'], ...desktop },
    },
    {
      name: 'Desktop WebKit',
      use: { ...devices['Desktop Safari'], ...desktop },
    },
  ],
  webServer: [
    {
      // The real API, reading the repository's .env (database, Redis and storage from Docker), on its own
      // port and with the test admin origin, which its Origin check requires.
      command:
        'pnpm exec tsx --conditions=@zappyo/source --env-file-if-exists=../../.env src/main.ts',
      cwd: '../api',
      url: `${API_TEST_URL}/health/live`,
      // The bot check never calls Cloudflare in tests (decision 0029); the headless test browser counts
      // as a visitor in analytics (ANALYTICS_TEST_TRAFFIC, never in production).
      env: {
        API_PORT: String(API_TEST_PORT),
        ADMIN_ORIGIN: ADMIN_TEST_ORIGIN,
        BOT_CHECK_MODE: 'test',
        ANALYTICS_TEST_TRAFFIC: 'allow',
      },
      reuseExistingServer: !isCi,
      timeout: 60_000,
    },
    {
      // The worker, for the uploads the tests make (the image upload widget waits for processed media).
      // It is ready once the database, Redis, storage and ClamAV answer.
      command:
        'pnpm exec tsx --conditions=@zappyo/source --env-file-if-exists=../../.env src/main.ts',
      cwd: '../worker',
      url: `http://127.0.0.1:${String(WORKER_TEST_PORT)}/health/ready`,
      env: { WORKER_STATUS_PORT: String(WORKER_TEST_PORT), API_INTERNAL_URL: API_TEST_URL },
      reuseExistingServer: !isCi,
      timeout: 60_000,
    },
    {
      command: `node scripts/run-next.mjs build && node scripts/run-next.mjs start --port ${String(ADMIN_TEST_PORT)}`,
      url: `${ADMIN_TEST_ORIGIN}/internal/health`,
      // The browser calls /api on the admin origin; with no reverse proxy here the app forwards it.
      env: {
        ADMIN_API_REWRITE: 'true',
        ADMIN_ENABLE_GALLERY: 'true',
        ADMIN_ORIGIN: ADMIN_TEST_ORIGIN,
        API_INTERNAL_URL: API_TEST_URL,
      },
      reuseExistingServer: !isCi,
      timeout: 240_000,
    },
  ],
});
