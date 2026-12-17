/**
 * The read-only smoke set (P8-PL-11, decision 0031 section 3): a few checks that a deployed site works, run
 * against staging after a deploy (and production after a release) where the full scenarios cannot run,
 * because they need test switches production refuses and the server's data stores.
 *
 * Nothing here writes: no sign-in, no form, no setting, no analytics event (the site sends none from an
 * automated browser). It reads the homepage, a category, a game page with its player, search, the sitemap
 * and robots.txt, and the API through the proxy. It starts no server and reads no `.env`:
 *
 *   SMOKE_BASE_URL=https://staging.zappyo.games pnpm test:smoke
 *
 * The site needs at least one published game in a category; the checks say so when it has none.
 */
import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.SMOKE_BASE_URL ?? '';
if (!/^https?:\/\/[^/]+$/.test(baseURL)) {
  throw new Error(
    'SMOKE_BASE_URL must name the site to check, as an origin such as https://staging.zappyo.games.',
  );
}
const isCi = process.env.CI === 'true';
/** A Chromium already on the machine (some sandboxes have one that does not match our Playwright version). */
const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const chromiumLaunch =
  chromiumPath === undefined ? {} : { launchOptions: { executablePath: chromiumPath } };

export default defineConfig({
  testDir: 'smoke',
  testMatch: '**/*.smoke.ts',
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  reporter: isCi ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL, trace: 'off' },
  // One desktop browser: the first game in the sitemap may be made for desktops only, and the full browser
  // and phone coverage is the scenarios' (kyp/testing.md section 6).
  projects: [
    {
      name: 'Desktop Chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        ...chromiumLaunch,
      },
    },
  ],
});
