/**
 * The end-to-end scenarios (kyp/testing.md sections 4 and 6). They start the system the way the admin
 * panel's own browser tests do: the API on its test port, the worker and a production build of the admin
 * panel, all against the Docker services prepared by `pnpm run setup`, and a production build of the
 * website on its own test port (P2-AD-24, for the real builds played on the game page, P2-FE-15). Every
 * scenario runs on desktop Chromium, Firefox and WebKit, and on a phone with Chromium and WebKit.
 *
 * With `E2E_EXTERNAL_SERVERS=true` nothing is started: the tests use servers that already run, named by
 * `E2E_ADMIN_ORIGIN`, `E2E_WEB_ORIGIN`, `E2E_API_URL` and the other variables `pnpm release-stack` writes.
 * The nightly run uses it for the release images in the production Compose stack (P8-PL-11, decision
 * 0034). Set these in the real environment, not in `.env`: the address constants are read before `.env`.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

import { defineConfig, devices } from '@playwright/test';

import { WORKER_TEST_PORT } from '@admin-tests/test-servers';

import {
  ADMIN_TEST_ORIGIN,
  ADMIN_TEST_PORT,
  API_TEST_PORT,
  API_TEST_URL,
} from './fixtures/admin-accounts';
import { WEB_TEST_ORIGIN, WEB_TEST_PORT } from './fixtures/website';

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
 * In CI the whole run stops after 32 minutes by default (the pull-request job allows 50), so a stuck test
 * still ends in a report that names it, instead of the job being cancelled with no output. The nightly
 * release-stack job, which runs longer, sets its own limit.
 */
const globalTimeoutMinutes = Number(process.env.E2E_GLOBAL_TIMEOUT_MINUTES ?? '32');
/** A Chromium already on the machine (some sandboxes have one that does not match our Playwright version). */
const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const chromiumLaunch =
  chromiumPath === undefined ? {} : { launchOptions: { executablePath: chromiumPath } };
const desktop = { viewport: { width: 1440, height: 900 } };

const BROWSER_PROJECTS = [
  {
    name: 'Desktop Chromium',
    use: { ...devices['Desktop Chrome'], ...desktop, ...chromiumLaunch },
  },
  { name: 'Desktop Firefox', use: { ...devices['Desktop Firefox'], ...desktop } },
  { name: 'Desktop WebKit', use: { ...devices['Desktop Safari'], ...desktop } },
  { name: 'Phone Chromium', use: { ...devices['Pixel 7'], ...chromiumLaunch } },
  { name: 'Phone WebKit', use: { ...devices['iPhone 15'] } },
];
/**
 * Tests that change what the whole site shows (the homepage's order, registration, the site name, the SEO
 * settings, the footer menus). Saving the homepage order sends every section, so a section another test adds
 * at the same time would make it fail, and the cache-refresh tests check that a change leaves an unrelated
 * page's cached data alone, which a refresh sent by another test would spoil (P4-FE-14). The SEO checks crawl
 * the whole site (P4-PL-03), so they run there too, where no other test adds or deletes data meanwhile. The
 * ad scenarios (P5-PL-04) turn ads on for the whole site, and put every ad setting back after each test, so
 * no other test ever sees an ad. These run in a project of their own, after the browser projects, one test
 * at a time. The Phase 7 settings scenarios (P7-PL-03) change the site name, close the site for maintenance
 * and switch a feature off, so they run there too.
 */
const SITE_WIDE_TESTS = [
  'public-site/homepage-and-settings.spec.ts',
  'public-site/cache-refresh.spec.ts',
  'public-site/seo-checks.spec.ts',
  'public-site/footer-navigation.spec.ts',
  'scenarios/19-admin-runs-an-ad-campaign.spec.ts',
  'scenarios/23-a-broken-ad-provider-never-breaks-the-site.spec.ts',
  'analytics-and-settings/site-settings-reach-the-website.spec.ts',
];

export default defineConfig({
  // The numbered scenarios, the real builds played on the website (P2-FE-15), admin changes reaching
  // the public website (P3-AD-09), and analytics and settings end to end (P7-PL-03).
  testDir: '.',
  testMatch: [
    'scenarios/**/*.spec.ts',
    'real-builds/**/*.spec.ts',
    'public-site/**/*.spec.ts',
    'analytics-and-settings/**/*.spec.ts',
  ],
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  ...(isCi ? { globalTimeout: globalTimeoutMinutes * 60_000 } : {}),
  reporter: isCi ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: ADMIN_TEST_ORIGIN, trace: 'off' },
  projects: [
    ...BROWSER_PROJECTS.map((project) => ({ ...project, testIgnore: SITE_WIDE_TESTS })),
    {
      // Run with `--project="Site-wide Chromium"`; it waits for the browser projects to finish.
      name: 'Site-wide Chromium',
      testMatch: SITE_WIDE_TESTS,
      // One file at a time as well as one test at a time within each file.
      workers: 1,
      use: { ...devices['Desktop Chrome'], ...desktop, ...chromiumLaunch },
      dependencies: BROWSER_PROJECTS.map((project) => project.name),
    },
  ],
  webServer: externalServers
    ? []
    : [
        {
          command:
            'pnpm exec tsx --conditions=@zappyo/source --env-file-if-exists=../../.env src/main.ts',
          cwd: '../../apps/api',
          url: `${API_TEST_URL}/health/live`,
          // WEB_ORIGIN: the only page a published game's host lets frame it (`frame-ancestors`).
          env: {
            API_PORT: String(API_TEST_PORT),
            ADMIN_ORIGIN: ADMIN_TEST_ORIGIN,
            WEB_ORIGIN: WEB_TEST_ORIGIN,
            // The bot check never calls Cloudflare in tests (decision 0029).
            BOT_CHECK_MODE: 'test',
            // The headless test browser counts as a visitor in analytics (never in production).
            ANALYTICS_TEST_TRAFFIC: 'allow',
          },
          reuseExistingServer: !isCi,
          timeout: 60_000,
        },
        {
          // The worker, for the builds the scenarios upload: it scans and unpacks them. It is ready once the
          // database, Redis, storage and ClamAV answer.
          command:
            'pnpm exec tsx --conditions=@zappyo/source --env-file-if-exists=../../.env src/main.ts',
          cwd: '../../apps/worker',
          url: `http://127.0.0.1:${String(WORKER_TEST_PORT)}/health/ready`,
          // WEB_INTERNAL_URL: admin changes refresh the test website's cache (P3-BE-07).
          env: {
            WORKER_STATUS_PORT: String(WORKER_TEST_PORT),
            API_INTERNAL_URL: API_TEST_URL,
            WEB_INTERNAL_URL: WEB_TEST_ORIGIN,
          },
          reuseExistingServer: !isCi,
          timeout: 60_000,
        },
        {
          // First the packages the admin panel reads from their dist/ (decision 0017; cached by Turborepo), then
          // the admin panel itself, built here because its /api forwarding address is fixed at build time.
          command: `pnpm exec turbo run build --filter="@zappyo/admin^..." --output-logs=errors-only && node scripts/run-next.mjs build && node scripts/run-next.mjs start --port ${String(ADMIN_TEST_PORT)}`,
          cwd: '../../apps/admin',
          url: `${ADMIN_TEST_ORIGIN}/internal/health`,
          // The browser calls /api on the admin origin; with no reverse proxy here the app forwards it.
          // WEB_ORIGIN: "View on site" opens the test website (P3-AD-08).
          env: {
            ADMIN_API_REWRITE: 'true',
            ADMIN_ORIGIN: ADMIN_TEST_ORIGIN,
            API_INTERNAL_URL: API_TEST_URL,
            WEB_ORIGIN: WEB_TEST_ORIGIN,
          },
          reuseExistingServer: !isCi,
          timeout: 240_000,
        },
        {
          // The website, built here against the test API (its /api forwarding address is fixed at build time).
          // Its data cache on disk is emptied first: Next.js keeps tag refreshes in the server's memory only,
          // so a copy stored by an earlier server (ads turned on by a test, say) would outlive the refresh.
          command: `rm -rf .next/cache/fetch-cache && pnpm exec turbo run build --filter="@zappyo/web^..." --output-logs=errors-only && node scripts/run-next.mjs build && node scripts/run-next.mjs start --port ${String(WEB_TEST_PORT)}`,
          cwd: '../../apps/web',
          url: `${WEB_TEST_ORIGIN}/internal/health`,
          // The trusted external domains are read again every second, so scenario 15 sees the one it adds.
          env: {
            API_INTERNAL_URL: API_TEST_URL,
            WEB_ORIGIN: WEB_TEST_ORIGIN,
            WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS: '1',
            // Indexing on, as in production, so the SEO checks see the real robots rules (P4-PL-03); the
            // website's own tests keep it off.
            WEB_ALLOW_INDEXING: 'true',
            // Analytics events are sent from this automated browser too (decision 0030 section 6).
            ANALYTICS_COUNT_AUTOMATED_BROWSERS: 'true',
          },
          reuseExistingServer: !isCi,
          timeout: 240_000,
        },
      ],
});
