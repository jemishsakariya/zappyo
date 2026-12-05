/**
 * Browser tests for the admin panel (kyp/adminpanel/testing.md). They run against a production build of the
 * admin panel and the real API. Every pull request runs Desktop Chromium; Firefox and WebKit run on the main
 * branch and before a release.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

import { defineConfig, devices } from '@playwright/test';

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

const PORT = 3101;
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
      // The real API, reading the repository's .env (database, Redis and storage from Docker).
      command:
        'pnpm exec tsx --conditions=@zappyo/source --env-file-if-exists=../../.env src/main.ts',
      cwd: '../api',
      url: 'http://localhost:4000/health/live',
      reuseExistingServer: !isCi,
      timeout: 60_000,
    },
    {
      command: `node scripts/run-next.mjs build && node scripts/run-next.mjs start --port ${PORT}`,
      url: `http://localhost:${PORT}/internal/health`,
      // The browser calls /api on the admin origin; with no reverse proxy here the app forwards it.
      env: { ADMIN_API_REWRITE: 'true' },
      reuseExistingServer: !isCi,
      timeout: 240_000,
    },
  ],
});
