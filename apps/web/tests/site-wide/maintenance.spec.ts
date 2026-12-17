/**
 * P4-FE-13: maintenance mode closes the whole public site in one step and opens it again in one step. The
 * setting is stored as an admin save stores it; within 30 seconds every visitor page answers `503` with
 * `Retry-After`, `Cache-Control: no-store` and the branded page, while `/internal/health` keeps answering.
 * It closes every page, so it runs in "Site-wide Chromium" (playwright.config.ts), and it always puts the
 * stored setting back and waits for the site to open before it ends.
 */
import { type APIRequestContext } from '@playwright/test';

import { readMaintenanceSettings, storeMaintenanceSettings } from '../support/backend-state';
import { expect, test } from '../support/csp-test';

/** The proxy reads the switch at most every 30 seconds; this leaves room for a slow page. */
const SWITCH_TIMEOUT_MS = 45_000;
const MESSAGE = 'The maintenance test is running. Back in two minutes.';
const RETRY_AFTER_SECONDS = 120;

/** The stored setting before the test, put back whatever happens. */
let original: string | undefined;

async function statusOf(request: APIRequestContext, path: string): Promise<number> {
  return (await request.get(path, { maxRedirects: 0 })).status();
}

async function waitForStatus(
  request: APIRequestContext,
  path: string,
  status: number,
): Promise<void> {
  await expect
    .poll(() => statusOf(request, path), { timeout: SWITCH_TIMEOUT_MS, intervals: [1_000] })
    .toBe(status);
}

test.describe('maintenance mode', () => {
  test.describe.configure({ mode: 'serial' });

  test.afterAll(async ({ request }) => {
    test.setTimeout(SWITCH_TIMEOUT_MS + 15_000);
    if (original === undefined) {
      return;
    }
    await storeMaintenanceSettings(original);
    original = undefined;
    await waitForStatus(request, '/', 200);
  });

  test('turning the setting on closes every visitor page, and off opens them again', async ({
    page,
    request,
  }) => {
    test.setTimeout(3 * SWITCH_TIMEOUT_MS);
    original = await readMaintenanceSettings();
    await storeMaintenanceSettings(
      JSON.stringify({
        isEnabled: true,
        message: MESSAGE,
        retryAfterSeconds: RETRY_AFTER_SECONDS,
      }),
    );
    await waitForStatus(request, '/', 503);

    for (const path of ['/', '/games', '/new-games', '/robots.txt', '/no-such-page']) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(503);
      expect(response.headers()['retry-after'], path).toBe(String(RETRY_AFTER_SECONDS));
      expect(response.headers()['cache-control'], path).toBe('no-store');
      expect(await response.text(), path).toContain(MESSAGE);
    }
    expect(await statusOf(request, '/internal/health')).toBe(200);

    const answer = await page.goto('/games');
    expect(answer?.status()).toBe(503);
    await expect(
      page.getByRole('heading', { level: 1, name: 'We’ll be right back' }),
    ).toBeVisible();
    await expect(page.getByText(MESSAGE)).toBeVisible();
    // The built-in logo stays reachable, and the page's own style applies under the policy's nonce.
    const logo = page.locator('img[src="/brand/zappyo-logo.webp"]');
    await expect(logo).toBeVisible();
    expect(
      await logo.evaluate((image) => image instanceof HTMLImageElement && image.naturalWidth > 0),
    ).toBe(true);
    expect(
      await page.locator('section').evaluate((box) => getComputedStyle(box).borderRadius),
    ).toBe('24px');

    if (original === undefined) {
      throw new Error('The stored setting was not read.');
    }
    await storeMaintenanceSettings(original);
    original = undefined;
    await waitForStatus(request, '/', 200);
    const reopened = await page.goto('/games');
    expect(reopened?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: 'We’ll be right back' })).toHaveCount(
      0,
    );
  });
});
