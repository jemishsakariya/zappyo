/**
 * Browser tests for the admin panel (kyp/adminpanel/testing.md). They run against a production build of the
 * admin panel, the real API and the worker. Every pull request runs Desktop Chromium; Firefox and WebKit run on the main
 * branch and before a release; the tablet and phone projects run the main flows by hand and, from P8-PL-11, nightly.
 *
 * With `E2E_EXTERNAL_SERVERS=true` nothing is started: the tests use the release images in the production
 * Compose stack, named by `E2E_ADMIN_ORIGIN`, `E2E_API_URL` and the other variables `pnpm release-stack`
 * writes (the nightly run, P8-AD-10, decision 0034). Set these in the real environment, not in `.env`.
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
/** Servers started elsewhere (the release stack): no `webServer` here. */
const externalServers = process.env.E2E_EXTERNAL_SERVERS === 'true';
/**
 * Against the release stack the whole run stops after this many minutes (`E2E_GLOBAL_TIMEOUT_MINUTES`), so
 * a stuck test still ends in a report that names it, instead of the job being cancelled with no output.
 */
const globalTimeoutMinutes = Number(process.env.E2E_GLOBAL_TIMEOUT_MINUTES ?? '0');
/** A Chromium already on the machine (some sandboxes have one that does not match our Playwright version). */
const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const chromiumLaunch =
  chromiumPath === undefined ? {} : { launchOptions: { executablePath: chromiumPath } };
const desktop = { viewport: { width: 1440, height: 900 } };

/**
 * The main flows, also run at tablet and phone widths (P8-AD-04): sign-in with two-factor, the dashboard,
 * a game's status changes (hiding it among them), a submission review, and every main screen without
 * sideways scrolling. The games list's own tests (filters, bulk actions) are written for the table, so they
 * run on the tablet, where the table stays, and not on the phone, where it turns into cards. The tablet and
 * phone projects are not part of the pull-request jobs; they run by hand and, from P8-PL-11, every night.
 */
const PHONE_FLOWS = [
  'scenario-1-admin-logs-in.spec.ts',
  'sign-in.spec.ts',
  'two-factor.spec.ts',
  'dashboard.spec.ts',
  'game-publication.spec.ts',
  'submissions.spec.ts',
  'responsive.spec.ts',
];
const TABLET_FLOWS = [...PHONE_FLOWS, 'games.spec.ts'];
/**
 * The panel's tablet layout starts at 768px (kyp/adminpanel/ui-ux.md section 14). The Galaxy Tab S4's
 * own 712px is below it, so the Chromium tablet takes the iPad Mini's size, 768 by 1024.
 */
const tablet = { viewport: { width: 768, height: 1024 } };

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: isCi,
  globalTimeout: globalTimeoutMinutes * 60_000,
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
    {
      // Draws the pictures of kyp/adminpanel/admin-guide.md (`pnpm guide:images`); never a test run.
      name: 'Admin guide',
      testMatch: '**/*.guide.ts',
      use: { ...devices['Desktop Chrome'], ...chromiumLaunch },
    },
    {
      name: 'Tablet Chromium',
      testMatch: TABLET_FLOWS,
      use: { ...devices['Galaxy Tab S4'], ...tablet, ...chromiumLaunch },
    },
    {
      name: 'Phone Chromium',
      testMatch: PHONE_FLOWS,
      use: { ...devices['Pixel 7'], ...chromiumLaunch },
    },
    {
      name: 'Tablet WebKit',
      testMatch: TABLET_FLOWS,
      use: { ...devices['iPad Mini'] },
    },
    {
      name: 'Phone WebKit',
      testMatch: PHONE_FLOWS,
      use: { ...devices['iPhone 15'] },
    },
  ],
  webServer: externalServers
    ? []
    : [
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
