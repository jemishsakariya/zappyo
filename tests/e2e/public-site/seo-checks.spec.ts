/**
 * P4-PL-03: the automated SEO checks. The website here runs with indexing on, as in production
 * (`WEB_ALLOW_INDEXING`, playwright.config.ts), so the robots rules are the real ones. The test publishes a
 * game in a new category and leaves a second game as a draft, then crawls the site with JavaScript off
 * from the home page and every sitemap page (the crawl of P4-FE-12) and checks each page type:
 * one `<title>`, one meta description, one `h1`; on indexable pages a canonical address, the Open Graph
 * tags, `index` robots and JSON-LD of the expected types; `noindex` on the personal pages, search and the
 * admin panel; a draft is not served and not in a sitemap; the sitemap files follow the sitemap protocol
 * and every address they list answers `200`. Game hosts send `X-Robots-Tag: noindex` on every file, which
 * the proxy's own test checks (`infrastructure/proxy/test/proxy.integration.test.ts`).
 */
import { expect, request as playwrightRequest, test, type Page } from '@playwright/test';
import { refreshCaches, revalidateWebsiteTags } from '@web-tests/cache-refresh';
import { crawlSite, sitemapPathsOf, type CrawledPage, type PageFacts } from '@web-tests/site-crawl';
import { z } from 'zod';

import { ADMIN_TEST_ORIGIN, createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { createTestGame, deleteTestGames } from '../fixtures/game-builds';
import { deleteTestCategories } from '../fixtures/publication';
import {
  expectOnWebsite,
  publishedGamesInNewCategory,
  uniqueSuffix,
} from '../fixtures/public-site';
import { WEB_TEST_ORIGIN } from '../fixtures/website';

test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

/** Links the site has before their pages exist (Phase 6), as in the website's own crawl. */
const KNOWN_PHASE_6_GAPS = new Set(['/submit-game', '/contact-us']);

/** The pages that are `noindex` by design (`unindexedPageMetadata`): personal and account pages, search. */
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

const SITEMAP_NAMESPACE = 'http://www.sitemaps.org/schemas/sitemap/0.9';
/** The sitemap protocol's limits: addresses per file and characters per address. */
const MAX_SITEMAP_ENTRIES = 50_000;
const MAX_LOC_LENGTH = 2_048;
/** W3C datetime, as `lastmod` takes it: a date, or a date and time with a zone. */
const W3C_DATETIME = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/;
const CHANGE_FREQUENCIES = new Set([
  'always',
  'hourly',
  'daily',
  'weekly',
  'monthly',
  'yearly',
  'never',
]);

/** What the SEO checks read off a page, besides what the crawl reads. */
type SeoFacts = {
  readonly titleCount: number;
  readonly descriptionCount: number;
  readonly canonicals: readonly string[];
  readonly openGraph: Readonly<Record<string, string>>;
  readonly jsonLdContexts: readonly string[];
  readonly jsonLdTypes: readonly string[];
};

const JsonLdSchema = z.object({
  '@context': z.string(),
  '@graph': z.array(z.object({ '@type': z.string() })),
});

/** One sitemap file as the browser's XML parser read it. */
const ParsedSitemapSchema = z.object({
  parseError: z.string().nullable(),
  rootName: z.string(),
  rootNamespace: z.string().nullable(),
  entries: z.array(
    z.object({
      name: z.string(),
      namespace: z.string().nullable(),
      children: z.array(
        z.object({ name: z.string(), namespace: z.string().nullable(), text: z.string() }),
      ),
    }),
  ),
});
type ParsedSitemap = z.infer<typeof ParsedSitemapSchema>;

/** The JSON-LD types a page must carry, by its address (kyp/frontend/seo.md section 6). */
function expectedJsonLdTypes(path: string): string[] {
  const types = ['Organization', 'WebSite'];
  if (path === '/') {
    return types;
  }
  types.push('BreadcrumbList');
  if (/^\/games\/[^/?]+$/.test(path)) {
    types.push('VideoGame');
  }
  if (/^\/blog\/(?!category\/)[^/?]+$/.test(path)) {
    types.push('BlogPosting');
  }
  return types;
}

/** Parses an XML text with the browser's own parser, which reports a document that is not well formed. */
async function parseSitemap(page: Page, xml: string): Promise<ParsedSitemap> {
  return ParsedSitemapSchema.parse(
    await page.evaluate((text) => {
      const document = new DOMParser().parseFromString(text, 'application/xml');
      const error = document.querySelector('parsererror');
      const root = document.documentElement;
      return {
        parseError: error === null ? null : (error.textContent ?? 'parse error'),
        rootName: root.localName,
        rootNamespace: root.namespaceURI,
        entries: [...root.children].map((entry) => ({
          name: entry.localName,
          namespace: entry.namespaceURI,
          children: [...entry.children].map((child) => ({
            name: child.localName,
            namespace: child.namespaceURI,
            text: child.textContent,
          })),
        })),
      };
    }, xml),
  );
}

/** What is wrong with one sitemap file by the sitemap protocol (the rules of its XML schema). */
function sitemapProblems(file: string, sitemap: ParsedSitemap, kind: 'index' | 'urls'): string[] {
  const problems: string[] = [];
  const [rootName, entryName] = kind === 'index' ? ['sitemapindex', 'sitemap'] : ['urlset', 'url'];
  if (sitemap.parseError !== null) {
    return [`${file}: not well-formed XML (${sitemap.parseError})`];
  }
  if (sitemap.rootName !== rootName || sitemap.rootNamespace !== SITEMAP_NAMESPACE) {
    problems.push(`${file}: the root is not <${rootName}> in the sitemap namespace`);
  }
  if (sitemap.entries.length > MAX_SITEMAP_ENTRIES) {
    problems.push(`${file}: more than ${String(MAX_SITEMAP_ENTRIES)} entries`);
  }
  sitemap.entries.forEach((entry, position) => {
    const where = `${file} entry ${String(position + 1)}`;
    if (entry.name !== entryName || entry.namespace !== SITEMAP_NAMESPACE) {
      problems.push(`${where}: <${entry.name}> where <${entryName}> belongs`);
      return;
    }
    // Elements of other namespaces (images, alternate languages) are allowed by the schema.
    const own = entry.children.filter((child) => child.namespace === SITEMAP_NAMESPACE);
    const locs = own.filter((child) => child.name === 'loc');
    const loc = locs[0]?.text.trim() ?? '';
    if (locs.length !== 1 || !/^https?:\/\/[^\s]+$/.test(loc) || loc.length > MAX_LOC_LENGTH) {
      problems.push(
        `${where}: needs one absolute <loc> of at most ${String(MAX_LOC_LENGTH)} characters`,
      );
    }
    const allowed =
      kind === 'index' ? ['loc', 'lastmod'] : ['loc', 'lastmod', 'changefreq', 'priority'];
    for (const child of own) {
      const text = child.text.trim();
      if (!allowed.includes(child.name)) {
        problems.push(`${where}: <${child.name}> is not a sitemap element here`);
      } else if (own.filter((other) => other.name === child.name).length > 1) {
        problems.push(`${where}: more than one <${child.name}>`);
      } else if (child.name === 'lastmod' && !W3C_DATETIME.test(text)) {
        problems.push(`${where}: <lastmod> "${text}" is not a W3C datetime`);
      } else if (child.name === 'changefreq' && !CHANGE_FREQUENCIES.has(text)) {
        problems.push(`${where}: <changefreq> "${text}" is not allowed`);
      } else if (child.name === 'priority' && !/^(0(\.\d+)?|1(\.0+)?)$/.test(text)) {
        problems.push(`${where}: <priority> "${text}" is not between 0.0 and 1.0`);
      }
    }
  });
  return problems;
}

function pathOf(page: CrawledPage): string {
  return page.path.split('?')[0] ?? page.path;
}

test('every page type carries its metadata, robots rules and JSON-LD, and the sitemaps are valid', async ({
  page,
  context,
}) => {
  test.setTimeout(600_000);
  await signInThroughApi(context, await createTestAdmin());
  const suffix = uniqueSuffix();
  const { games } = await publishedGamesInNewCategory(page, `SEO Checks ${suffix}`, [
    `SEO Checks Game ${suffix}`,
  ]);
  const draft = await createTestGame(page, `SEO Checks Draft ${suffix}`, []);
  const site = await context.newPage();
  for (const game of games) {
    await expectOnWebsite(site, `/games/${game.slug}`, async (opened) => {
      await expect(opened.getByRole('heading', { level: 1 })).toHaveText(game.title);
    });
  }

  // Other tests delete their rows straight from the database, so make every cached copy stale first.
  const website = await playwrightRequest.newContext({ baseURL: WEB_TEST_ORIGIN });
  await refreshCaches(website, ['home', 'categories', 'games', 'seo', 'navigation', 'settings']);
  await revalidateWebsiteTags(website, ['tags', 'collections', 'pages', 'blog', 'faqs']);

  // The sitemaps: each file follows the protocol, and every address it lists is crawled below.
  const problems: string[] = [];
  const indexXml = await (await website.get('/sitemap.xml')).text();
  const index = await parseSitemap(site, indexXml);
  problems.push(...sitemapProblems('/sitemap.xml', index, 'index'));
  const listedPaths: string[] = [];
  for (const entry of index.entries) {
    const file = new URL(
      entry.children.find((child) => child.name === 'loc')?.text ?? '/',
      WEB_TEST_ORIGIN,
    ).pathname;
    const xml = await (await website.get(file)).text();
    problems.push(...sitemapProblems(file, await parseSitemap(site, xml), 'urls'));
    listedPaths.push(...sitemapPathsOf(xml, WEB_TEST_ORIGIN));
  }
  expect(problems, 'sitemap files that break the protocol').toEqual([]);
  expect(listedPaths, 'the published game is in a sitemap').toContain(
    `/games/${games[0]?.slug ?? ''}`,
  );
  expect(listedPaths, 'the draft is in no sitemap').not.toContain(`/games/${draft.slug}`);

  // The crawl, as a search engine reads the site: JavaScript off.
  const seoFacts = new Map<string, SeoFacts>();
  const reader = await context
    .browser()
    ?.newContext({ baseURL: WEB_TEST_ORIGIN, javaScriptEnabled: false });
  if (reader === undefined) {
    throw new Error('No browser to crawl with.');
  }
  const crawled = await crawlSite({
    origin: WEB_TEST_ORIGIN,
    maxPages: 3000,
    parallel: 6,
    listedPaths,
    fetchPage: async (path) => {
      const tab = await reader.newPage();
      try {
        const response = await tab.goto(path, { waitUntil: 'domcontentloaded' });
        const status = response?.status() ?? 0;
        if (status !== 200) {
          return { status, facts: null };
        }
        const { facts, seo } = await tab.evaluate(() => {
          const contents = (selector: string): string[] =>
            [...document.querySelectorAll(selector)].map(
              (element) => element.getAttribute('content') ?? element.getAttribute('href') ?? '',
            );
          const jsonLdScripts = [
            ...document.querySelectorAll('script[type="application/ld+json"]'),
          ].map((script) => script.textContent);
          return {
            facts: {
              hrefs: [...document.querySelectorAll('a[href]')].map(
                (anchor) => anchor.getAttribute('href') ?? '',
              ),
              title: document.title,
              description: contents('meta[name="description"]')[0] ?? '',
              h1Count: document.querySelectorAll('h1').length,
              robots: contents('meta[name="robots"]').join(', '),
              breadcrumbLength:
                document.querySelector('nav[aria-label="Breadcrumb"]')?.querySelectorAll('li')
                  .length ?? null,
              jsonLdScripts,
            },
            seo: {
              // Next.js streams the metadata of a page rendered on request into the body for visitors that are not
              // known bots, so a title counts wherever it is, except an SVG's own title.
              titleCount: [...document.querySelectorAll('title')].filter(
                (title) => title.closest('svg') === null,
              ).length,
              descriptionCount: document.querySelectorAll('meta[name="description"]').length,
              canonicals: contents('link[rel="canonical"]'),
              openGraph: Object.fromEntries(
                [...document.querySelectorAll('meta[property^="og:"]')].map((meta) => [
                  meta.getAttribute('property') ?? '',
                  meta.getAttribute('content') ?? '',
                ]),
              ),
              jsonLdScripts,
            },
          };
        });
        const parsed = seo.jsonLdScripts.map((text) => JsonLdSchema.parse(JSON.parse(text)));
        seoFacts.set(path, {
          titleCount: seo.titleCount,
          descriptionCount: seo.descriptionCount,
          canonicals: seo.canonicals,
          openGraph: seo.openGraph,
          jsonLdContexts: parsed.map((script) => script['@context']),
          jsonLdTypes: parsed.flatMap((script) => script['@graph'].map((node) => node['@type'])),
        });
        const crawlFacts: PageFacts = facts;
        return { status, facts: crawlFacts };
      } finally {
        await tab.close();
      }
    },
  });
  await reader.close();
  const pages = [...crawled.values()];

  const broken = pages.filter(
    (crawledPage) => crawledPage.status !== 200 && !KNOWN_PHASE_6_GAPS.has(crawledPage.path),
  );
  expect(
    broken.map((crawledPage) => `${crawledPage.path} (${String(crawledPage.status)})`),
    'broken links and sitemap addresses',
  ).toEqual([]);

  const findings: string[] = [];
  for (const crawledPage of pages.filter((served) => served.status === 200)) {
    const seo = seoFacts.get(crawledPage.path);
    const where = crawledPage.path;
    if (seo === undefined) {
      findings.push(`${where}: not read`);
      continue;
    }
    if (seo.titleCount !== 1 || crawledPage.title === '') {
      findings.push(`${where}: ${String(seo.titleCount)} titles`);
    }
    if (seo.descriptionCount !== 1 || crawledPage.description === '') {
      findings.push(`${where}: ${String(seo.descriptionCount)} meta descriptions`);
    }
    if (crawledPage.h1Count !== 1) {
      findings.push(`${where}: ${String(crawledPage.h1Count)} h1`);
    }
    if (seo.jsonLdContexts.some((jsonLdContext) => jsonLdContext !== 'https://schema.org')) {
      findings.push(`${where}: JSON-LD without the schema.org context`);
    }
    if (UNINDEXED_PATHS.has(pathOf(crawledPage))) {
      if (!crawledPage.isNoindex) {
        findings.push(`${where}: should be noindex`);
      }
      continue;
    }
    if (crawledPage.isNoindex) {
      findings.push(`${where}: noindex on an indexable page`);
    }
    const [canonical, ...extraCanonicals] = seo.canonicals;
    if (canonical === undefined || extraCanonicals.length > 0) {
      findings.push(`${where}: ${String(seo.canonicals.length)} canonical links`);
    } else {
      const url = new URL(canonical);
      if (`${url.pathname}${url.search}` !== crawledPage.path) {
        findings.push(`${where}: canonical ${canonical}`);
      }
      if (seo.openGraph['og:url'] !== canonical) {
        findings.push(
          `${where}: og:url ${seo.openGraph['og:url'] ?? 'missing'} is not the canonical`,
        );
      }
    }
    for (const property of ['og:title', 'og:description', 'og:type', 'og:image']) {
      if ((seo.openGraph[property] ?? '') === '') {
        findings.push(`${where}: no ${property}`);
      }
    }
    if (!/^https?:\/\//.test(seo.openGraph['og:image'] ?? '')) {
      findings.push(`${where}: og:image is not an absolute address`);
    }
    const missingTypes = expectedJsonLdTypes(crawledPage.path).filter(
      (type) => !seo.jsonLdTypes.includes(type),
    );
    if (missingTypes.length > 0) {
      findings.push(`${where}: no ${missingTypes.join(', ')} JSON-LD`);
    }
  }
  expect(findings, 'pages whose metadata is missing or wrong').toEqual([]);

  // Pages kept out of search engines: a draft, search results and the admin panel.
  expect((await website.get(`/games/${draft.slug}`)).status(), 'a draft game').toBe(404);
  await site.goto(`${WEB_TEST_ORIGIN}/search?q=game`);
  await expect(site.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  const adminLogin = await website.get(`${ADMIN_TEST_ORIGIN}/login`);
  expect(adminLogin.headers()['x-robots-tag'], 'the admin panel').toMatch(/noindex/);

  test.info().annotations.push({
    type: 'crawl',
    description: `${String(pages.length)} pages, ${String(listedPaths.length)} in sitemaps`,
  });
  await website.dispose();
});
