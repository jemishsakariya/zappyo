/**
 * What every visitor uses on the public website, on the whole running system (P3-PL-04): the sidebar
 * collapses (a drawer on a phone), the theme switch keeps its choice, a phone held the wrong way for a
 * game is asked to turn, and each page type has no accessibility problems axe can find.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import { routeGameHostsToProxy, startGameHost, type ProxyContainer } from '../fixtures/game-host';
import {
  expectOnWebsite,
  gamePath,
  openWebsite,
  publishedGamesInNewCategory,
  uniqueSuffix,
} from '../fixtures/public-site';
import { deleteTestCategories } from '../fixtures/publication';
import { gameFrame, pressPlay, publishRealBuild, WEB_TEST_ORIGIN } from '../fixtures/website';

let proxy: ProxyContainer | undefined;

test.afterAll(() => {
  proxy?.stop();
});

test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test('the sidebar collapses to its rail and stays so after a reload, or opens as a drawer on a phone', async ({
  page,
  isMobile,
}) => {
  await page.goto(WEB_TEST_ORIGIN);
  if (isMobile) {
    // While the drawer is open the page behind it is hidden from the accessibility tree.
    await page.locator('button[aria-label="Toggle menu"]').click();
    const drawer = page.getByRole('dialog', { name: 'Menu' });
    await expect(drawer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    return;
  }
  // The open sidebar and its rail (kyp/frontend/ui-ux-design-system.md); the width animates between them.
  const sidebar = page.locator('#site-sidebar');
  const toggle = page.getByRole('button', { name: 'Toggle menu' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(sidebar).toHaveCSS('width', '232px');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar).toHaveCSS('width', '64px');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-sidebar', 'rail');
  await expect(sidebar).toHaveCSS('width', '64px');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(sidebar).toHaveCSS('width', '232px');
});

test('the theme switch changes the theme at once and keeps it after a reload', async ({ page }) => {
  await page.goto(WEB_TEST_ORIGIN);
  const html = page.locator('html');
  const startTheme = await html.getAttribute('data-theme');
  const otherTheme = startTheme === 'dark' ? 'light' : 'dark';

  await page.getByRole('button', { name: `Switch to ${otherTheme} theme` }).click();
  await expect(html).toHaveAttribute('data-theme', otherTheme);
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', otherTheme);
  await expect(
    page.getByRole('button', { name: `Switch to ${String(startTheme)} theme` }),
  ).toBeVisible();
});

test('a phone held upright is asked to turn for a landscape game, which starts once turned', async ({
  page,
  context,
  isMobile,
}) => {
  test.skip(!isMobile, 'Only a phone is asked to turn.');
  test.setTimeout(360_000);
  proxy ??= await startGameHost();
  await signInThroughApi(context, await createTestAdmin());
  const game = await publishRealBuild(page, 'example-canvas-sdk.zip', {
    playerSettings: { orientation: 'LANDSCAPE' },
  });

  const site = await openWebsite(context);
  await routeGameHostsToProxy(site, proxy);
  await site.goto(`${WEB_TEST_ORIGIN}${gamePath(game)}`);
  await pressPlay(site, game);
  const hint = site.getByRole('status').filter({ hasText: 'Rotate your device' });
  await expect(hint).toContainText('This game plays in landscape.');
  await expect(gameFrame(site)).toHaveCount(0);

  const upright = site.viewportSize() ?? { width: 390, height: 800 };
  await site.setViewportSize({ width: upright.height, height: upright.width });
  await expect(hint).toHaveCount(0);
  await expect(site.frameLocator('iframe').locator('html')).toHaveAttribute(
    'data-game-state',
    'ready',
    { timeout: 30_000 },
  );
});

test('each page type has no accessibility problems axe can find', async ({ page, context }) => {
  test.setTimeout(180_000);
  await signInThroughApi(context, await createTestAdmin());
  const suffix = uniqueSuffix();
  const { category, games } = await publishedGamesInNewCategory(page, `Axe ${suffix}`, [
    `Axe Game ${suffix}`,
  ]);
  const game = games[0];
  if (game === undefined) {
    throw new Error('No game was made.');
  }

  const site = await openWebsite(context);
  const pages = [
    '/',
    `/category/${category.slug}`,
    gamePath(game),
    `/search?q=${suffix}`,
    '/favorites',
    '/recently-played',
    '/a-page-that-does-not-exist',
  ];
  for (const path of pages) {
    await expectOnWebsite(site, path, async () => {
      await expect(site.getByRole('heading', { level: 1 })).toBeAttached();
    });
    // Colours are measured once they have settled: a colour transition still running (WebKit draws the
    // 404 page in the browser and can still be fading in its background) gives axe a colour in between.
    await site.waitForFunction(() =>
      document.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
    );
    const results = await new AxeBuilder({ page: site }).analyze();
    // Each problem names its elements, so a failure in CI says what to fix.
    expect(
      results.violations.map(
        (violation) =>
          `${path} ${violation.id}: ${violation.help} (${violation.nodes
            .map((node) => `${node.target.join(' ')}: ${node.failureSummary ?? ''}`)
            .join('; ')})`,
      ),
    ).toEqual([]);
  }
});
