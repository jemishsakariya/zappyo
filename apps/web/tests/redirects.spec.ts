/**
 * P4-FE-06: an address the website cannot find goes, in one hop, to where its content is now. A game whose
 * slug changed (the API stores that redirect itself; here the row is written as the API writes it), an
 * admin-made temporary redirect, and an upper-case address each redirect; an unknown address is a 404. The
 * redirect made by a slug change in the admin panel is covered end to end by
 * `tests/e2e/public-site/cache-refresh.spec.ts`.
 */
import { randomUUID } from 'node:crypto';

import { type APIRequestContext } from '@playwright/test';

import { refreshCaches } from './support/cache-refresh';
import { createCatalog, removeCatalog, type Catalog } from './support/catalog-state';
import { expect, test } from './support/csp-test';
import { withClient } from './support/database';

/** The one project these tests run in: they change shared data. */
const ONLY_PROJECT = 'Desktop Chromium';

let catalog: Catalog | undefined;
const redirectPaths: string[] = [];

function theCatalog(): Catalog {
  if (catalog === undefined) {
    throw new Error('The test data was not made.');
  }
  return catalog;
}

/** Stores a redirect the way the API does: normalised paths, the code, and who made it. */
async function addRedirect(
  fromPath: string,
  toPath: string,
  statusCode: 301 | 302,
  isAutomatic: boolean,
): Promise<void> {
  redirectPaths.push(fromPath);
  await withClient(async (client) => {
    await client.query(
      `insert into url_redirects (id, from_path, to_path, status_code, is_automatic, updated_at)
       values ($1, $2, $3, $4, $5, now())`,
      [randomUUID(), fromPath, toPath, statusCode, isAutomatic],
    );
  });
}

/** The first answer for a path, without following redirects. */
async function firstHop(
  request: APIRequestContext,
  path: string,
): Promise<{ status: number; location: string | null }> {
  const response = await request.get(path, { maxRedirects: 0 });
  const location = response.headers()['location'];
  return {
    status: response.status(),
    location: location === undefined ? null : new URL(location, 'http://site.test').pathname,
  };
}

test.describe('redirects for content that moved', () => {
  test.describe.configure({ mode: 'serial' });

  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeAll(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
    catalog = await createCatalog({
      categories: [{ name: 'Moved Racers', hue: 120 }],
      games: [{ title: 'Moved Drift', categories: [0] }],
    });
  });

  test.afterAll(async () => {
    await withClient(async (client) => {
      await client.query(`delete from url_redirects where from_path = any($1)`, [redirectPaths]);
    });
    if (catalog !== undefined) {
      await removeCatalog(catalog);
    }
  });

  test('an old game address answers one permanent redirect to the game’s new address', async ({
    request,
    page,
  }) => {
    const game = theCatalog().games[0];
    if (game === undefined) {
      throw new Error('The test game was not made.');
    }
    const oldPath = `/games/${game.slug}-before`;
    await addRedirect(oldPath, `/games/${game.slug}`, 301, true);
    await refreshCaches(request, ['seo']);

    expect(await firstHop(request, oldPath)).toEqual({
      status: 308,
      location: `/games/${game.slug}`,
    });
    // One hop: the target is the page itself, not another redirect.
    expect((await firstHop(request, `/games/${game.slug}`)).status).toBe(200);

    await page.goto(oldPath);
    await expect(page).toHaveURL(new RegExp(`/games/${game.slug}$`));
    await expect(page.getByRole('heading', { level: 1, name: game.name })).toBeVisible();
  });

  test('an admin-made temporary redirect answers a temporary redirect', async ({ request }) => {
    const category = theCatalog().categories[0];
    if (category === undefined) {
      throw new Error('The test category was not made.');
    }
    const oldPath = `/category/${category.slug}-sale`;
    await addRedirect(oldPath, `/category/${category.slug}`, 302, false);
    await refreshCaches(request, ['seo']);

    expect(await firstHop(request, oldPath)).toEqual({
      status: 307,
      location: `/category/${category.slug}`,
    });
  });

  test('an upper-case address goes to its lower-case form, and an unknown one is a 404', async ({
    request,
  }) => {
    const game = theCatalog().games[0];
    if (game === undefined) {
      throw new Error('The test game was not made.');
    }
    expect(await firstHop(request, `/games/${game.slug.toUpperCase()}`)).toEqual({
      status: 308,
      location: `/games/${game.slug}`,
    });
    expect((await firstHop(request, `/games/no-such-game-${randomUUID()}`)).status).toBe(404);
    expect((await firstHop(request, `/category/no-such-category-${randomUUID()}`)).status).toBe(
      404,
    );
  });
});
