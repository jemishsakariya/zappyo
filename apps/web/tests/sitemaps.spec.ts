/**
 * P4-FE-04 and P4-FE-05: `/sitemap.xml` lists the child files, a game file follows publish, unpublish and a
 * slug change once the cache is refreshed, and `/robots.txt` is served as text. The tests run with indexing
 * off, so `robots.txt` disallows everything; the production rules are unit-tested and checked by the SEO
 * crawl (P4-PL-03).
 */
import { type APIRequestContext } from '@playwright/test';

import { createCatalog, removeCatalog, type Catalog } from './support/catalog-state';
import { refreshCaches } from './support/cache-refresh';
import { expect, test } from './support/csp-test';
import { withClient } from './support/database';

/** The one project these tests run in: they change shared data. */
const ONLY_PROJECT = 'Desktop Chromium';

let catalog: Catalog | undefined;
/** A published game of the first test's own, so the index has a games file whatever other tests do. */
let indexCatalog: Catalog | undefined;

function theGame(): { id: string; slug: string } {
  const game = catalog?.games[0];
  if (game === undefined) {
    throw new Error('The test data was not made.');
  }
  return game;
}

/** The `<loc>` addresses of one sitemap file. */
async function locations(request: APIRequestContext, path: string): Promise<string[]> {
  const response = await request.get(path);
  expect(response.status(), path).toBe(200);
  expect(response.headers()['content-type']).toBe('application/xml; charset=utf-8');
  return [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => match[1] ?? '',
  );
}

/** The game sitemap files the index lists. */
async function gameFiles(request: APIRequestContext): Promise<string[]> {
  return (await locations(request, '/sitemap.xml'))
    .map((url) => new URL(url).pathname)
    .filter((path) => /^\/sitemaps\/games(-\d+)?\.xml$/.test(path));
}

async function listedGamePaths(request: APIRequestContext): Promise<string[]> {
  const paths: string[] = [];
  for (const file of await gameFiles(request)) {
    paths.push(...(await locations(request, file)).map((url) => new URL(url).pathname));
  }
  return paths;
}

test.describe('sitemaps and robots.txt', () => {
  test.describe.configure({ mode: 'serial' });

  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeAll(({}, testInfo) => {
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
  });

  test.afterAll(async () => {
    for (const made of [catalog, indexCatalog]) {
      if (made !== undefined) {
        await removeCatalog(made);
      }
    }
  });

  test('the index lists the fixed pages and the game files, each served as XML', async ({
    request,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? 'http://localhost').origin;
    indexCatalog = await createCatalog({
      categories: [{ name: 'Index Racers', hue: 80 }],
      games: [{ title: 'Index Drift', categories: [0] }],
    });
    await refreshCaches(request, ['games']);
    const files = await locations(request, '/sitemap.xml');
    expect(files).toContain(`${origin}/sitemaps/static.xml`);
    expect((await gameFiles(request)).length).toBeGreaterThan(0);
    for (const file of files) {
      await locations(request, new URL(file).pathname);
    }
    expect(await locations(request, '/sitemaps/static.xml')).toContain(`${origin}/`);
    expect((await request.get('/sitemaps/unknown.xml')).status()).toBe(404);
  });

  test('a game appears once published, leaves when unpublished and moves with its slug', async ({
    request,
  }) => {
    // Read once first, so the website holds a cached copy that only a refresh may change.
    await listedGamePaths(request);
    catalog = await createCatalog({
      categories: [{ name: 'Map Racers', hue: 40 }],
      games: [{ title: 'Map Drift', categories: [0] }],
    });
    const game = theGame();
    await refreshCaches(request, ['games']);
    expect(await listedGamePaths(request)).toContain(`/games/${game.slug}`);

    await withClient(async (client) => {
      await client.query(`update games set status = 'HIDDEN' where id = $1`, [game.id]);
    });
    await refreshCaches(request, ['games']);
    expect(await listedGamePaths(request)).not.toContain(`/games/${game.slug}`);

    const newSlug = `${game.slug}-moved`;
    await withClient(async (client) => {
      await client.query(`update games set status = 'PUBLISHED', slug = $1 where id = $2`, [
        newSlug,
        game.id,
      ]);
    });
    await refreshCaches(request, ['games']);
    const paths = await listedGamePaths(request);
    expect(paths).toContain(`/games/${newSlug}`);
    expect(paths).not.toContain(`/games/${game.slug}`);
  });

  test('robots.txt is plain text, and disallows everything outside production', async ({
    request,
  }) => {
    const response = await request.get('/robots.txt');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('text/plain; charset=utf-8');
    expect(await response.text()).toBe('User-agent: *\nDisallow: /\n');
  });
});
