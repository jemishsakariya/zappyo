/**
 * P4-FE-03: the structured data (JSON-LD) in the HTML of the home, game and category pages: the site's
 * `Organization` and `WebSite` everywhere, a game's `VideoGame` with its shown rating, and a `BreadcrumbList`
 * that equals the visible breadcrumb. Every script parses and carries the page's nonce.
 */
import { type Page } from '@playwright/test';

import { createCatalog, removeCatalog, type Catalog } from './support/catalog-state';
import { expect, test } from './support/csp-test';
import { withClient } from './support/database';

/** The one project these tests run in: they share the data they make. */
const ONLY_PROJECT = 'Desktop Chromium';
/** The policy is enforced since P8-FE-07; the report-only name stays accepted for the way back. */
const CSP_HEADERS = ['content-security-policy', 'content-security-policy-report-only'];

let catalog: Catalog | undefined;

type JsonLdNode = { '@type': string } & Record<string, unknown>;

function isNode(value: unknown): value is JsonLdNode {
  return typeof value === 'object' && value !== null && '@type' in value;
}

function itemSlug(list: 'categories' | 'games', index: number): string {
  const slug = catalog?.[list][index]?.slug;
  if (slug === undefined) {
    throw new Error('The test data was not made.');
  }
  return slug;
}

/** Every structured-data node of the page now open, and the nonces of their scripts. */
async function structuredDataOf(page: Page): Promise<{ nodes: JsonLdNode[]; nonces: string[] }> {
  const scripts = await page.evaluate(() =>
    [...document.querySelectorAll('script[type="application/ld+json"]')].map((script) => ({
      text: script.textContent,
      nonce: script instanceof HTMLScriptElement ? script.nonce : '',
    })),
  );
  const nodes = scripts.flatMap((script) => {
    const parsed: unknown = JSON.parse(script.text ?? '');
    expect(parsed).toMatchObject({ '@context': 'https://schema.org' });
    const graph: unknown =
      typeof parsed === 'object' && parsed !== null && '@graph' in parsed ? parsed['@graph'] : [];
    return Array.isArray(graph) ? graph.filter(isNode) : [];
  });
  return { nodes, nonces: scripts.map((script) => script.nonce) };
}

function nodeOf(nodes: readonly JsonLdNode[], type: string): JsonLdNode | undefined {
  return nodes.find((node) => node['@type'] === type);
}

/** The visible breadcrumb's labels, in order. */
async function visibleBreadcrumb(page: Page): Promise<string[]> {
  return (
    page
      .getByRole('navigation', { name: 'Breadcrumb' })
      .getByRole('listitem')
      // Each item's link or text; the "/" after it is decoration.
      .locator(':scope > :first-child')
      .allInnerTexts()
  );
}

function breadcrumbNames(node: JsonLdNode | undefined): unknown[] {
  const items = node?.itemListElement;
  return Array.isArray(items) ? items.map((item: { name?: unknown }) => item.name) : [];
}

test.describe('structured data', () => {
  test.describe.configure({ mode: 'serial' });

  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeAll(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
    catalog = await createCatalog({
      categories: [{ name: 'Data Racers', hue: 40 }],
      games: [{ title: 'Data Drift', categories: [0] }],
    });
    const gameId = catalog.games[0]?.id;
    // Enough real votes for the page to show the like share.
    await withClient(async (client) => {
      await client.query('update games set likes_count = 45, dislikes_count = 5 where id = $1', [
        gameId,
      ]);
    });
  });

  test.afterAll(async () => {
    if (catalog !== undefined) {
      await removeCatalog(catalog);
    }
  });

  test('every page names the site and its search, in scripts that carry the nonce', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? 'http://localhost').origin;
    const response = await page.goto('/');
    const headers = response?.headers() ?? {};
    const policy = CSP_HEADERS.map((name) => headers[name] ?? '').join(' ');
    const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
    expect(nonce).toBeDefined();
    const { nodes, nonces } = await structuredDataOf(page);
    expect(new Set(nonces)).toEqual(new Set([nonce]));
    expect(nodeOf(nodes, 'Organization')).toMatchObject({
      '@id': `${origin}/#organization`,
      url: `${origin}/`,
    });
    expect(nodeOf(nodes, 'WebSite')).toMatchObject({
      potentialAction: {
        '@type': 'SearchAction',
        target: { urlTemplate: `${origin}/search?q={search_term_string}` },
      },
    });
  });

  test('a game describes itself with its shown rating and its breadcrumb', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? 'http://localhost').origin;
    const path = `/games/${itemSlug('games', 0)}`;
    await page.goto(path);
    const { nodes } = await structuredDataOf(page);
    expect(nodeOf(nodes, 'VideoGame')).toMatchObject({
      name: 'Data Drift',
      url: `${origin}${path}`,
      genre: ['Data Racers'],
      offers: { '@type': 'Offer', price: 0 },
      aggregateRating: { ratingValue: 90, bestRating: 100, worstRating: 0, ratingCount: 50 },
    });
    await expect(page.getByLabel('90% liked').first()).toBeVisible();
    expect(breadcrumbNames(nodeOf(nodes, 'BreadcrumbList'))).toEqual(await visibleBreadcrumb(page));
  });

  test('a category’s breadcrumb equals the visible one', async ({ page }) => {
    await page.goto(`/category/${itemSlug('categories', 0)}`);
    const { nodes } = await structuredDataOf(page);
    expect(breadcrumbNames(nodeOf(nodes, 'BreadcrumbList'))).toEqual(await visibleBreadcrumb(page));
    expect(nodeOf(nodes, 'VideoGame')).toBeUndefined();
  });
});
