/**
 * Browser tests for the website (kyp/frontend/testing.md section 4). They run against a production build
 * of the website and the real API. Every pull request runs the Chromium projects; Firefox, WebKit and the
 * WebKit phone run nightly (P8-FE-05, `.github/workflows/nightly.yml`). Screenshots are compared in
 * Chromium only, where the approved images are drawn; the other browsers check behaviour.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

import { defineConfig, devices } from '@playwright/test';

// The tests read the same root .env as the servers they start (database, Redis, the revalidation secret).
// Variables already set win. NODE_ENV is left out: `next build` refuses NODE_ENV=development.
const rootEnvFile = path.join(import.meta.dirname, '../../.env');
if (existsSync(rootEnvFile)) {
  for (const [name, value] of Object.entries(parseEnv(readFileSync(rootEnvFile, 'utf8')))) {
    if (name !== 'NODE_ENV' && process.env[name] === undefined && value !== undefined) {
      process.env[name] = value;
    }
  }
}

const PORT = 3100;
/**
 * The website's address in these tests, for both servers: the API accepts a browser's `POST` only from the
 * website's own origin (security.md), and `.env` names the development port.
 */
const WEB_ORIGIN = `http://localhost:${String(PORT)}`;
const isCi = process.env.CI === 'true';
/** A Chromium already on the machine (some sandboxes have one that does not match our Playwright version). */
const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const chromiumLaunch =
  chromiumPath === undefined ? {} : { launchOptions: { executablePath: chromiumPath } };
/**
 * The player account tests open and close registration, a setting of the whole site that changes every
 * page's header. They run in a project of their own, after the others, so no other test sees it open.
 */
const ACCOUNT_TESTS = '**/accounts/*.spec.ts';
/**
 * Tests that change what every page shows (the menus, maintenance mode). They run in a project of their
 * own, one file at a time, after the account tests, so no other test sees the change.
 */
const SITE_WIDE_TESTS = '**/site-wide/*.spec.ts';
/** The files the browser and phone projects leave to the two projects above. */
const SERIAL_TESTS = [ACCOUNT_TESTS, SITE_WIDE_TESTS];
const desktopChrome = {
  ...devices['Desktop Chrome'],
  viewport: { width: 1440, height: 900 },
  ...chromiumLaunch,
};

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  reporter: isCi ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
  },
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.01 },
  },
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{testFilePath}/{arg}{ext}',
  projects: [
    {
      name: 'Desktop Chromium',
      testIgnore: SERIAL_TESTS,
      use: desktopChrome,
    },
    {
      name: 'Phone Chromium',
      testIgnore: SERIAL_TESTS,
      use: { ...devices['Pixel 7'], ...chromiumLaunch },
    },
    {
      name: 'Desktop Firefox',
      testIgnore: SERIAL_TESTS,
      ignoreSnapshots: true,
      use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'Desktop WebKit',
      testIgnore: SERIAL_TESTS,
      ignoreSnapshots: true,
      use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'Phone WebKit',
      testIgnore: SERIAL_TESTS,
      ignoreSnapshots: true,
      use: { ...devices['iPhone 15'] },
    },
    {
      // Run with `--project="Accounts Chromium"`; the two Chromium projects run first.
      name: 'Accounts Chromium',
      testMatch: ACCOUNT_TESTS,
      // One file at a time: each opens registration at its start and closes it at its end.
      workers: 1,
      dependencies: ['Desktop Chromium', 'Phone Chromium'],
      use: desktopChrome,
    },
    {
      // Run with `--project="Site-wide Chromium"`; the account tests (and the two before them) run first.
      name: 'Site-wide Chromium',
      testMatch: SITE_WIDE_TESTS,
      workers: 1,
      dependencies: ['Accounts Chromium'],
      use: desktopChrome,
    },
  ],
  webServer: [
    {
      // The real API, reading the repository's .env (database, Redis and storage from Docker).
      command:
        'pnpm exec tsx --conditions=@zappyo/source --env-file-if-exists=../../.env src/main.ts',
      cwd: '../api',
      // The bot check never calls Cloudflare in tests (decision 0029); the headless test browser counts
      // as a visitor in analytics (ANALYTICS_TEST_TRAFFIC, never in production).
      env: { WEB_ORIGIN, BOT_CHECK_MODE: 'test', ANALYTICS_TEST_TRAFFIC: 'allow' },
      url: 'http://localhost:4000/health/live',
      reuseExistingServer: !isCi,
      timeout: 60_000,
    },
    {
      // The data cache on disk is emptied first: Next.js keeps tag revalidations in the server's memory, so
      // a new server would otherwise serve what an earlier run left there (another test's ad settings).
      command: `rm -rf .next/cache/fetch-cache && node scripts/run-next.mjs build && node scripts/run-next.mjs start --port ${PORT}`,
      url: `http://localhost:${PORT}/internal/health`,
      // The component gallery shows only when this is on (never in production). Analytics events are sent
      // from this automated browser too, so the tests can check them (decision 0030 section 6).
      // The policy's ad and trusted-frame hosts are read again every second, so a test that turns AdSense
      // on sees the enforced policy allow its script at once (P8-FE-07).
      env: {
        WEB_ENABLE_GALLERY: 'true',
        WEB_ORIGIN,
        ANALYTICS_COUNT_AUTOMATED_BROWSERS: 'true',
        WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS: '1',
      },
      reuseExistingServer: !isCi,
      timeout: 240_000,
    },
  ],
});
