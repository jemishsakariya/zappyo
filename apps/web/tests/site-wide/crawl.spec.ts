/**
 * P4-FE-12: crawls the seeded site from the home page with plain links (the server's HTML, as a search
 * engine reads it) and checks: no internal link is broken; every published game is reachable; every page has
 * one `h1`, a title and a description; every
 * page a sitemap lists is served and indexable; every indexable page below home has a visible breadcrumb with a
 * `BreadcrumbList` of the same length. It runs in the site-wide project, after the
 * other browser tests, so no test adds or removes data while it reads; it first makes every cache stale so it
 * sees the database as it is now. Run it alone with
 * `pnpm exec playwright test tests/site-wide/crawl.spec.ts --project "Site-wide Chromium" --no-deps`.
 */
import { expect, test } from '@playwright/test';
import { z } from 'zod';

import { refreshCaches, revalidateWebsiteTags } from '../support/cache-refresh';
import {
  crawlSite,
  internalPathOf,
  sitemapPathsOf,
  type CrawledPage,
  type PageFacts,
} from '../support/site-crawl';

/**
 * Links the site has before their pages exist: the developer block and footer point at `/submit-game`,
 * which comes later in Phase 6 (plan P4-PL-01 note on P4-FE-12). `/contact-us` exists since P6-FE-07.
 */
const KNOWN_PHASE_6_GAPS = new Set(['/submit-game']);

/**
 * The pages that are `noindex` by design (`unindexedPageMetadata`): personal and account pages and search.
 * They need no breadcrumb. The robots tag cannot tell them apart here: outside production every page is
 * `noindex` (`WEB_ALLOW_INDEXING`).
 */
const UNINDEXED_PATHS = new Set([
  '/recently-played',
  '/favorites',
  '/account',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/search',
]);

/** More than the seeded site has, so a crawl that stops here means a link loop to look at. */
const MAX_PAGES = 3000;

const GamesPageSchema = z.object({
  data: z.array(z.object({ slug: z.string() })),
  meta: z.object({ totalPages: z.number() }),
});

function listOf(pages: readonly CrawledPage[]): string {
  return pages
    .map((page) => `${page.path} (${String(page.status)}) from ${page.linkedFrom.join(', ')}`)
    .join('\n');
}

test.describe('site crawl', () => {
  test('keeps only this site’s page links, with the page number as the one query', () => {
    const origin = 'https://zappyo.test';
    expect(internalPathOf('/games?sort=new&page=2#top', origin)).toBe('/games?page=2');
    expect(internalPathOf('https://zappyo.test/blog', origin)).toBe('/blog');
    expect(internalPathOf('https://example.com/', origin)).toBeNull();
    expect(internalPathOf('mailto:hi@zappyo.test', origin)).toBeNull();
    expect(internalPathOf('/api/v1/games', origin)).toBeNull();
    expect(internalPathOf('/sitemap.xml', origin)).toBeNull();
  });

  test('the seeded site has no broken link, every game is reachable, and every page describes itself', async ({
    browser,
    request,
    baseURL,
  }) => {
    test.setTimeout(600_000);
    const origin = new URL(baseURL ?? 'http://localhost:3100').origin;
    // Other tests delete their rows straight from the database, so cached lists can still name them.
    await refreshCaches(request, ['home', 'categories', 'games', 'seo', 'navigation', 'settings']);
    await revalidateWebsiteTags(request, ['tags', 'collections', 'pages', 'blog', 'faqs']);
    // Every page the sitemaps list is checked too, linked or not (a tag no game shows yet, a CMS page).
    const sitemapIndex = await (await request.get('/sitemap.xml')).text();
    const listedPaths: string[] = [];
    for (const match of sitemapIndex.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      const file = new URL(match[1] ?? '/', origin).pathname;
      listedPaths.push(...sitemapPathsOf(await (await request.get(file)).text(), origin));
    }
    expect(listedPaths.length, 'the sitemaps list pages').toBeGreaterThan(0);
    // JavaScript off: the page as the server wrote it, which is what a crawler reads.
    const context = await browser.newContext({ baseURL: origin, javaScriptEnabled: false });
    const crawled = await crawlSite({
      origin,
      maxPages: MAX_PAGES,
      parallel: 6,
      listedPaths,
      fetchPage: async (path) => {
        const page = await context.newPage();
        try {
          const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
          const status = response?.status() ?? 0;
          if (status !== 200) {
            return { status, facts: null };
          }
          const facts: PageFacts = await page.evaluate(() => ({
            hrefs: [...document.querySelectorAll('a[href]')].map(
              (anchor) => anchor.getAttribute('href') ?? '',
            ),
            title: document.title,
            description:
              document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '',
            h1Count: document.querySelectorAll('h1').length,
            robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '',
            breadcrumbLength:
              document.querySelector('nav[aria-label="Breadcrumb"]')?.querySelectorAll('li')
                .length ?? null,
            jsonLdScripts: [...document.querySelectorAll('script[type="application/ld+json"]')].map(
              (script) => script.textContent,
            ),
          }));
          return { status, facts };
        } finally {
          await page.close();
        }
      },
    });
    await context.close();
    const pages = [...crawled.values()];
    expect(pages.length, 'the crawl stopped at its limit').toBeLessThan(MAX_PAGES);

    const broken = pages.filter(
      (page) => page.status !== 200 && !KNOWN_PHASE_6_GAPS.has(page.path),
    );
    expect(broken, `broken links:\n${listOf(broken)}`).toEqual([]);

    // Every published game the API lists is reachable by plain links from the home page.
    const gameSlugs: string[] = [];
    for (let page = 1; ; page += 1) {
      const answer = GamesPageSchema.parse(
        await (await request.get(`/api/v1/games?page=${String(page)}&pageSize=100`)).json(),
      );
      gameSlugs.push(...answer.data.map((game) => game.slug));
      if (page >= answer.meta.totalPages) {
        break;
      }
    }
    const unreachable = gameSlugs.filter((slug) => !crawled.has(`/games/${slug}`));
    expect(unreachable, 'games no link leads to').toEqual([]);

    const served = pages.filter((page) => page.status === 200);
    const undescribed = served.filter(
      (page) => page.h1Count !== 1 || page.title === '' || page.description === '',
    );
    expect(
      undescribed.map((page) => `${page.path}: h1 ${String(page.h1Count)}, title "${page.title}"`),
      'pages without exactly one h1, a title and a description',
    ).toEqual([]);

    // Indexable pages below home: a visible breadcrumb and a BreadcrumbList of the same length.
    const withoutBreadcrumb = served.filter(
      (page) =>
        page.path !== '/' &&
        !UNINDEXED_PATHS.has(page.path.split('?')[0] ?? page.path) &&
        (page.breadcrumbLength === null || page.breadcrumbLength !== page.breadcrumbJsonLdLength),
    );
    expect(
      withoutBreadcrumb.map(
        (page) =>
          `${page.path}: visible ${String(page.breadcrumbLength)}, JSON-LD ${String(page.breadcrumbJsonLdLength)}`,
      ),
      'indexable pages whose breadcrumb and BreadcrumbList differ',
    ).toEqual([]);

    // Each indexable page has a title of its own (seo.md section 13); page 2 and later say their number.
    const indexable = served.filter(
      (page) => !UNINDEXED_PATHS.has(page.path.split('?')[0] ?? page.path),
    );
    const pathsByTitle = new Map<string, string[]>();
    for (const page of indexable) {
      pathsByTitle.set(page.title, [...(pathsByTitle.get(page.title) ?? []), page.path]);
    }
    expect(
      [...pathsByTitle].filter(([, paths]) => paths.length > 1),
      'indexable pages that share a title',
    ).toEqual([]);

    // A sitemap lists only pages that are served and indexable.
    const badlyListed = listedPaths.filter(
      (path) => crawled.get(path)?.status !== 200 || UNINDEXED_PATHS.has(path),
    );
    expect(badlyListed, 'sitemap pages that are missing or unindexed').toEqual([]);

    test.info().annotations.push({
      type: 'crawl',
      description: `${String(pages.length)} pages (${String(listedPaths.length)} in sitemaps), ${String(gameSlugs.length)} games, sections ${[
        ...new Set(pages.map((page) => page.path.split(/[/?]/)[1] ?? '')),
      ].join(' ')}`,
    });
  });
});
