/**
 * The read-only smoke set (smoke.config.ts, P8-PL-11): the pages a visitor needs, read from the deployed
 * site. The pages to open are found the way a search engine finds them, from the sitemap, so the set works
 * on any catalogue and changes nothing. Every address is used by its path on SMOKE_BASE_URL: the sitemap
 * names the canonical origin, which may differ from the address being checked.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

interface SitePaths {
  games: string[];
  categories: string[];
}

/** The `<loc>` addresses of a sitemap file, as paths. */
function locPaths(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1] ?? '').pathname);
}

/** Reads the sitemap index and each file it lists, and keeps the game and category pages. */
async function sitePaths(request: APIRequestContext): Promise<SitePaths> {
  const index = await request.get('/sitemap.xml');
  expect(index.status()).toBe(200);
  const indexXml = await index.text();
  expect(indexXml).toContain('<sitemapindex');
  const paths: string[] = [];
  for (const file of locPaths(indexXml)) {
    const answer = await request.get(file);
    expect(answer.status(), file).toBe(200);
    const xml = await answer.text();
    expect(xml, file).toContain('<urlset');
    paths.push(...locPaths(xml));
  }
  return {
    games: paths.filter((path) => /^\/games\/[^/]+$/.test(path)),
    categories: paths.filter((path) => /^\/category\/[^/]+$/.test(path)),
  };
}

/** The first published game in the sitemap; the smoke set needs one. */
async function firstGame(request: APIRequestContext): Promise<string> {
  const [game] = (await sitePaths(request)).games;
  if (game === undefined) {
    throw new Error(
      'The sitemap lists no game: the site needs one published game for the smoke set.',
    );
  }
  return game;
}

/** Opens a game page and returns its title. */
async function openGamePage(page: Page, path: string): Promise<string> {
  const answer = await page.goto(path);
  expect(answer?.status()).toBe(200);
  const title = (await page.getByRole('heading', { level: 1 }).textContent()) ?? '';
  expect(title).not.toBe('');
  return title;
}

test('the API answers through the proxy, and the internal routes are refused', async ({
  request,
}) => {
  const settings = await request.get('/api/v1/settings');
  expect(settings.status()).toBe(200);
  expect(settings.headers()['content-type']).toContain('application/json');
  for (const path of ['/api/health/live', '/internal/health', '/api/internal/game-check']) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

test('the sitemap and robots.txt describe the site', async ({ request }) => {
  const { games, categories } = await sitePaths(request);
  expect(games.length, 'published games in the sitemap').toBeGreaterThan(0);
  expect(categories.length, 'categories in the sitemap').toBeGreaterThan(0);
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain('User-agent');
});

test('the homepage shows games', async ({ page }) => {
  const answer = await page.goto('/');
  expect(answer?.status()).toBe(200);
  await expect(page.locator('main a[href^="/games/"]').first()).toBeVisible();
});

test('a category page lists its games', async ({ page, request }) => {
  const [category] = (await sitePaths(request)).categories;
  expect(category, 'a category in the sitemap').toBeDefined();
  const answer = await page.goto(category ?? '/');
  expect(answer?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('main a[href^="/games/"]').first()).toBeVisible();
});

test('search finds a game by its title', async ({ page, request }) => {
  const game = await firstGame(request);
  const title = await openGamePage(page, game);

  await page.goto(`/search?q=${encodeURIComponent(title)}`);

  await expect(page.locator(`main a[href="${game}"]`).first()).toBeVisible();
});

test('a game page loads its player', async ({ page, request }) => {
  const title = await openGamePage(page, await firstGame(request));
  const play = page.getByRole('button', { name: `Play ${title}` });
  // A press that lands before the page is interactive does nothing, so it presses until Play has gone.
  await expect(async () => {
    if (await play.isVisible()) {
      await play.click({ timeout: 2_000 });
    }
    await expect(play).toHaveCount(0, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });

  await expect(page.locator('iframe')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'Restart the game' })).toBeEnabled();
});
