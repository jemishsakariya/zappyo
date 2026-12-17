/**
 * P4-FE-01 and P4-FE-02: the metadata in the HTML of the home, list, game, category, tag and collection
 * pages, built from the API's SEO values: a unique title and description, the canonical address, Open
 * Graph and the Twitter card; and the icons and web manifest. The tests run with indexing off, so every
 * page is `noindex` here; the indexable output is checked by the SEO crawl (P4-PL-03).
 */
import { type Page } from '@playwright/test';

import { createCatalog, removeCatalog, type Catalog } from './support/catalog-state';
import { expect, test } from './support/csp-test';

/** The one project these tests run in: they share the data they make. */
const ONLY_PROJECT = 'Desktop Chromium';

let catalog: Catalog | undefined;

function itemSlug(list: 'categories' | 'tags' | 'collections' | 'games', index: number): string {
  const slug = catalog?.[list][index]?.slug;
  if (slug === undefined) {
    throw new Error('The test data was not made.');
  }
  return slug;
}

type PageMetadata = {
  title: string;
  description: string | null;
  canonical: string | null;
  robots: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  ogImage: string | null;
  ogUrl: string | null;
  twitterCard: string | null;
};

/** The metadata tags of the page now open. */
async function metadataOf(page: Page): Promise<PageMetadata> {
  const content = (selector: string): Promise<string | null> =>
    page
      .locator(selector)
      .first()
      .getAttribute('content', { timeout: 1_000 })
      .catch(() => null);
  return {
    title: await page.title(),
    description: await content('meta[name="description"]'),
    canonical: await page
      .locator('link[rel="canonical"]')
      .first()
      .getAttribute('href', { timeout: 1_000 })
      .catch(() => null),
    robots: await content('meta[name="robots"]'),
    ogTitle: await content('meta[property="og:title"]'),
    ogDescription: await content('meta[property="og:description"]'),
    ogImage: await content('meta[property="og:image"]'),
    ogUrl: await content('meta[property="og:url"]'),
    twitterCard: await content('meta[name="twitter:card"]'),
  };
}

test.describe('page metadata', () => {
  test.describe.configure({ mode: 'serial' });

  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeAll(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
    catalog = await createCatalog({
      categories: [{ name: 'Meta Racers', hue: 40 }],
      tags: [{ name: 'Metadrift' }],
      games: [
        { title: 'Meta Drift', categories: [0], tags: [0] },
        { title: 'Meta Sprint', categories: [0], tags: [0] },
      ],
      collections: [{ title: 'Meta Picks', games: [0, 1] }],
    });
  });

  test.afterAll(async () => {
    if (catalog !== undefined) {
      await removeCatalog(catalog);
    }
  });

  test('every kind of page has its own title, description, canonical and sharing tags', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? 'http://localhost').origin;
    const pages = [
      { path: '/', title: /.+: .+/ },
      { path: '/games', title: /^All Games \| / },
      { path: '/new-games', title: /^New Games \| / },
      { path: `/games/${itemSlug('games', 0)}`, title: /^Meta Drift \| / },
      { path: `/category/${itemSlug('categories', 0)}`, title: /^Meta Racers Games \| / },
      { path: `/tag/${itemSlug('tags', 0)}`, title: /^Metadrift Games \| / },
      { path: `/collection/${itemSlug('collections', 0)}`, title: /^Meta Picks \| / },
    ];
    const seen: PageMetadata[] = [];
    for (const { path, title } of pages) {
      await page.goto(path);
      const metadata = await metadataOf(page);
      expect(metadata.title, path).toMatch(title);
      expect(metadata.description?.length ?? 0, path).toBeGreaterThan(0);
      expect(metadata.description?.length ?? 0, path).toBeLessThanOrEqual(155);
      // Next.js writes the home page's address without its final slash; both name the same page.
      expect(metadata.canonical, path).toBe(path === '/' ? origin : `${origin}${path}`);
      expect(metadata.ogUrl, path).toBe(metadata.canonical);
      expect(metadata.ogTitle?.length ?? 0, path).toBeGreaterThan(0);
      expect(metadata.ogDescription?.length ?? 0, path).toBeGreaterThan(0);
      expect(metadata.ogImage, path).toMatch(/^https?:\/\//);
      expect(metadata.twitterCard, path).toBe('summary_large_image');
      // Indexing is off outside production.
      expect(metadata.robots, path).toBe('noindex, nofollow');
      seen.push(metadata);
    }
    expect(new Set(seen.map((metadata) => metadata.title)).size).toBe(seen.length);
  });

  test('the sort and other parameters are never part of the canonical (page 2 is unit-tested)', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? 'http://localhost').origin;
    await page.goto(`/category/${itemSlug('categories', 0)}?sort=new&utm_source=test`);
    expect((await metadataOf(page)).canonical).toBe(
      `${origin}/category/${itemSlug('categories', 0)}`,
    );
  });

  test('the icons and the web manifest are served', async ({ page, request }) => {
    await page.goto('/');
    const icons = await page
      .locator('link[rel="icon"], link[rel="apple-touch-icon"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    for (const icon of [
      '/favicon.ico',
      '/icon.png',
      '/icon-192.png',
      '/icon-512.png',
      '/apple-icon.png',
    ]) {
      expect(icons).toContain(icon);
    }
    for (const icon of ['/favicon.ico', '/icon-192.png', '/icon-512.png', '/social-default.png']) {
      expect((await request.get(icon)).status(), icon).toBe(200);
    }
    const manifest = await request.get('/manifest.webmanifest');
    expect(manifest.headers()['content-type']).toContain('application/manifest+json');
    const body: unknown = await manifest.json();
    expect(body).toMatchObject({
      start_url: '/',
      icons: [
        { src: '/icon-192.png', sizes: '192x192' },
        { src: '/icon-512.png', sizes: '512x512' },
      ],
    });
  });
});
