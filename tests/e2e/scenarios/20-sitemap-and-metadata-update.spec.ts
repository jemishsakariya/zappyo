/**
 * Scenario 20, "Sitemap and metadata update correctly" (kyp/testing.md section 4; P4-PL-04, P4-AD-17). A
 * game is published, given its own meta title on the SEO tab (P4-AD-02), moved to a new slug, hidden,
 * published again and moved to the bin, all in the admin panel. After each step the website's game sitemap
 * and the game page's title and canonical address follow on their own (the API's refresh job), and the old
 * slug answers one permanent redirect to the new one (P4-BE-03, P4-FE-06; Next.js answers it with `308`,
 * which search engines treat as `301`). The game's publish requirements are filled through the API, as in
 * scenario 11.
 */
import { expect, test, type Page } from '@playwright/test';
import { waitForHydration } from '@admin-tests/hydration';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  deleteTestContent,
  pathsInSitemaps,
  titleAndCanonicalPath,
  trackTestRedirectPath,
  websiteFirstHop,
} from '../fixtures/cms-content';
import { createTestGame, deleteTestGames } from '../fixtures/game-builds';
import {
  confirmStatusAction,
  createTestCategory,
  deleteTestCategories,
  makeTestGameReady,
  openPublication,
  uploadGameImage,
} from '../fixtures/publication';
import {
  expectOnWebsite,
  gamePath,
  openWebsite,
  uniqueSuffix,
  WEBSITE_CATCH_UP_MS,
} from '../fixtures/public-site';

test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);
test.afterEach(deleteTestContent);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

/** Waits until the game sitemap lists `path` (`listed`) or no longer does. */
async function expectInGameSitemap(path: string, listed: boolean): Promise<void> {
  const poll = expect.poll(() => pathsInSitemaps('games'), { timeout: WEBSITE_CATCH_UP_MS });
  if (listed) {
    await poll.toContain(path);
  } else {
    await poll.not.toContain(path);
  }
}

/** Reads the game page until its title is `title`, then checks its canonical address is its own. */
async function expectGamePageMetadata(site: Page, slug: string, title: string): Promise<void> {
  await expectOnWebsite(site, gamePath({ slug }), async () => {
    expect((await titleAndCanonicalPath(site)).title).toBe(title);
  });
  expect((await titleAndCanonicalPath(site)).canonicalPath).toBe(gamePath({ slug }));
}

/** The status the website answers for a path, read until it is `status`. */
async function expectWebsiteStatus(path: string, status: string): Promise<void> {
  await expect.poll(() => websiteFirstHop(path), { timeout: WEBSITE_CATCH_UP_MS }).toBe(status);
}

test('the sitemap, the title and the canonical follow publish, a meta title, a new slug, hide and the bin', async ({
  page,
  context,
}) => {
  test.setTimeout(300_000);
  const suffix = uniqueSuffix();
  const title = `Sitemap Game ${suffix}`;
  const category = await createTestCategory(page, { name: `Scenario 20 ${suffix}` });
  const game = await createTestGame(page, title, [category.id]);
  await makeTestGameReady(page, game.id, await uploadGameImage(page));
  const site = await openWebsite(context);

  // Not published yet: not in the sitemap.
  expect(await pathsInSitemaps('games')).not.toContain(gamePath(game));

  // Published: in the sitemap, with the site's title pattern and its own canonical.
  await openPublication(page, game.id);
  await confirmStatusAction(page, 'Publish', `Publish '${title}'?`, 'Publish game');
  await expect(page.getByText('Game published')).toBeVisible();
  await expectInGameSitemap(gamePath(game), true);
  await expectOnWebsite(site, gamePath(game), async () => {
    await expect(site.getByRole('heading', { level: 1, name: title })).toBeVisible();
  });
  const published = await titleAndCanonicalPath(site);
  expect(published.title.startsWith(`${title} | `), published.title).toBe(true);
  expect(published.canonicalPath).toBe(gamePath(game));

  // A meta title on the SEO tab replaces the pattern.
  const metaTitle = `Play ${title} free in your browser`;
  await page.goto(`/games/${game.id}/seo`);
  const seo = page.getByRole('form', { name: 'Search engines and sharing' });
  await waitForHydration(seo.getByRole('button', { name: 'Save SEO' }));
  await seo.getByLabel('Meta title').fill(metaTitle);
  await seo.getByRole('button', { name: 'Save SEO' }).click();
  await expect(
    page.getByText('SEO saved. The website updates within a few seconds.'),
  ).toBeVisible();
  await expectGamePageMetadata(site, game.slug, metaTitle);

  // A new slug: the sitemap and the canonical move, and the old address redirects for good.
  const newSlug = `sitemap-game-moved-${suffix}`;
  trackTestRedirectPath(page, gamePath(game));
  await page.goto(`/games/${game.id}/basic`);
  const basic = page.getByRole('form', { name: 'Basic' });
  await waitForHydration(basic.getByRole('button', { name: 'Save', exact: true }));
  await basic.getByLabel('Slug (required)').fill(newSlug);
  await basic.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Game saved. The website updates within a few seconds.'),
  ).toBeVisible();
  await expectInGameSitemap(gamePath({ slug: newSlug }), true);
  await expectInGameSitemap(gamePath(game), false);
  await expectWebsiteStatus(gamePath(game), `308 ${gamePath({ slug: newSlug })}`);
  await expectGamePageMetadata(site, newSlug, metaTitle);

  // Hidden: out of the sitemap, and the page is gone.
  await openPublication(page, game.id);
  await confirmStatusAction(page, 'Hide', `Hide '${title}'?`, 'Hide game');
  await expect(page.getByText('Game hidden')).toBeVisible();
  await expectInGameSitemap(gamePath({ slug: newSlug }), false);
  await expectWebsiteStatus(gamePath({ slug: newSlug }), '404');

  // Published again, then moved to the bin: out of the sitemap again, and the page is gone.
  await confirmStatusAction(page, 'Publish', `Publish '${title}'?`, 'Publish game');
  await expect(page.getByText('Game published').last()).toBeVisible();
  await expectInGameSitemap(gamePath({ slug: newSlug }), true);
  await page.getByRole('button', { name: 'Move to bin' }).click();
  const bin = page.getByRole('alertdialog', { name: `Move '${title}' to the bin?` });
  await bin.getByRole('button', { name: 'Move to bin' }).click();
  await expect(page).toHaveURL(/\/games$/);
  await expectInGameSitemap(gamePath({ slug: newSlug }), false);
  await expectWebsiteStatus(gamePath({ slug: newSlug }), '404');
});
