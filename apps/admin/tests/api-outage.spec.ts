/**
 * P8-AD-08: with the API down, every screen of the panel still says something useful. Each request the
 * browser sends to the API gets a 503 (`page.route`); the session itself is read by the panel's server,
 * so the shell still opens, as it does when only the API's public address is down. Every screen that
 * loads data must then show its heading and the error state with the request id (kyp/adminpanel/ui-ux.md
 * section 7): never a blank page and never a spinner that turns forever.
 *
 * Reads are retried twice, two and four seconds apart (`services/query-client.ts`); the browser's clock
 * is moved on instead of waiting for them.
 */
import type { Page } from '@playwright/test';

import { expect, test } from './support/fixtures';
import { PANEL_ROUTES, withUnknownIds } from './support/panel-routes';

const OUTAGE_REQUEST_ID = 'outage-request-id';

/**
 * Screens that load nothing until the admin acts: a form for a new item, the first step of turning
 * two-factor on, the no-access notice. With the API down they show their form; the error comes on saving.
 */
const SCREENS_WITHOUT_DATA = new Set([
  '/account/two-factor',
  '/no-access',
  '/system/roles/new',
  '/collections/new',
  '/pages/new',
  '/blog/posts/new',
  '/games/new',
]);

/** The gallery shows the building blocks with made-up data; `gallery.spec.ts` checks its error state. */
const SKIPPED = new Set(['/internal/gallery']);

/** Every screen once (a route listed twice in the matrix, for two roles, is visited once). */
const SCREENS = [...new Set(PANEL_ROUTES.map((row) => row.route))].filter(
  (route) => !SKIPPED.has(route),
);

/** The screens in groups by their first part (`/games/…`, `/ads/…`), so the groups run side by side. */
const GROUPS = new Map<string, string[]>();
for (const route of SCREENS) {
  const group = route.split('/')[1] || 'dashboard';
  GROUPS.set(group, [...(GROUPS.get(group) ?? []), route]);
}

/** Answers every API request from the browser as an API that is down would. */
async function stopTheApi(page: Page): Promise<void> {
  await page.route('**/api/v1/**', async (route) => {
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      headers: { 'x-request-id': OUTAGE_REQUEST_ID },
      body: JSON.stringify({
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'The service is not available.',
          requestId: OUTAGE_REQUEST_ID,
        },
      }),
    });
  });
}

/** Both read retries together (2 s then 4 s), with room to spare. */
const ALL_RETRIES_MS = 8_000;

/**
 * Moves the clock on past the read retries until nothing on the screen is loading any more. Some parts
 * (a form's list of roles, a parent picker) load without a busy marker, so the clock then moves past
 * every retry once more.
 */
async function letTheRetriesRun(page: Page): Promise<void> {
  await expect(async () => {
    await page.clock.fastForward(2_000);
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 500 });
  }).toPass({ timeout: 20_000 });
  await page.clock.fastForward(ALL_RETRIES_MS);
}

for (const [group, routes] of GROUPS) {
  test(`with the API down, every ${group} screen shows its heading and the error with the request id`, async ({
    page,
    signInAs,
  }) => {
    test.setTimeout(30_000 + routes.length * 15_000);
    await signInAs({ roles: ['super-admin'] });
    await stopTheApi(page);
    await page.clock.install();
    for (const route of routes) {
      await page.goto(withUnknownIds(route));
      await expect(page.getByRole('heading', { level: 1 }), route).toBeVisible();
      await letTheRetriesRun(page);
      const errors = page.getByRole('main').getByText(/^We could not load /);
      if (SCREENS_WITHOUT_DATA.has(route)) {
        await expect(errors, route).toHaveCount(0);
        continue;
      }
      await expect(errors.first(), `${route} shows no error state`).toBeVisible();
      const count = await errors.count();
      await expect(
        page.getByRole('main').getByText(`Request id: ${OUTAGE_REQUEST_ID}`),
        route,
      ).toHaveCount(count);
    }
  });
}

test('an answer that is not the API’s (a proxy’s HTML page) still shows the error with its request id', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['super-admin'] });
  await page.route('**/api/v1/**', async (route) => {
    await route.fulfill({
      status: 502,
      contentType: 'text/html',
      headers: { 'x-request-id': 'proxy-request-id' },
      body: '<html><body><h1>502 Bad Gateway</h1></body></html>',
    });
  });
  await page.clock.install();
  await page.goto('/games');
  await letTheRetriesRun(page);
  const main = page.getByRole('main');
  await expect(main.getByText('We could not load the games')).toBeVisible();
  await expect(main.getByText('Request id: proxy-request-id')).toBeVisible();
  await expect(main).not.toContainText('Bad Gateway');
});
