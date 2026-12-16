/**
 * The site crawl (P4-FE-12): starts at the home page, follows every plain link to a page of this site, and
 * records what each page answered and what it says about itself. Pages are opened with JavaScript off, so it
 * reads the server's HTML only: a link that exists only after JavaScript runs does not count.
 */
import { z } from 'zod';

/** One page as the crawl saw it. */
export type CrawledPage = {
  readonly path: string;
  readonly status: number;
  /** The pages that link here (the first few), to say where a broken link is. */
  readonly linkedFrom: readonly string[];
  readonly title: string;
  readonly description: string;
  readonly h1Count: number;
  /** `noindex` in the robots meta tag. */
  readonly isNoindex: boolean;
  /** The visible breadcrumb's items, or `null` when the page has none. */
  readonly breadcrumbLength: number | null;
  /** The items of the page's `BreadcrumbList` JSON-LD, or `null` when it has none. */
  readonly breadcrumbJsonLdLength: number | null;
};

/** Paths the crawl never follows: not pages for visitors (the API, the internal routes, the files). */
const SKIPPED_PREFIXES = ['/api/', '/internal/', '/_next/', '/media/', '/brand/'];

/** The one query a page link keeps: the page number. A sort is the same content in another order. */
const KEPT_QUERY = 'page';

/**
 * The site path a link leads to, normalised (no `#…`, only `?page=` kept), or `null` for a link to another
 * site, a file, a mail address or a path the crawl skips.
 */
export function internalPathOf(href: string, origin: string): string | null {
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    return null;
  }
  if (SKIPPED_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    return null;
  }
  if (/\.(xml|txt|png|webp|jpg|svg|ico|webmanifest)$/.test(url.pathname)) {
    return null;
  }
  const page = url.searchParams.get(KEPT_QUERY);
  return page === null ? url.pathname : `${url.pathname}?${KEPT_QUERY}=${page}`;
}

/** A JSON-LD script: its nodes, and a `BreadcrumbList`'s items. */
const JsonLdScriptSchema = z.object({
  '@graph': z.array(
    z.object({ '@type': z.string(), itemListElement: z.array(z.unknown()).optional() }),
  ),
});

/** What the browser reads off a page: the raw facts, before they are checked. */
export type PageFacts = {
  readonly hrefs: readonly string[];
  readonly title: string;
  readonly description: string;
  readonly h1Count: number;
  readonly robots: string;
  readonly breadcrumbLength: number | null;
  readonly jsonLdScripts: readonly string[];
};

/** What a page says about itself, and the site paths it links to. */
export function readPage(
  facts: PageFacts,
  origin: string,
): Omit<CrawledPage, 'path' | 'status' | 'linkedFrom'> & { links: string[] } {
  const breadcrumbList = facts.jsonLdScripts
    .flatMap((text) => JsonLdScriptSchema.parse(JSON.parse(text))['@graph'])
    .find((node) => node['@type'] === 'BreadcrumbList');
  return {
    links: facts.hrefs.map((href) => internalPathOf(href, origin)).filter((path) => path !== null),
    title: facts.title.trim(),
    description: facts.description.trim(),
    h1Count: facts.h1Count,
    isNoindex: facts.robots.includes('noindex'),
    breadcrumbLength: facts.breadcrumbLength,
    breadcrumbJsonLdLength: breadcrumbList?.itemListElement?.length ?? null,
  };
}

/** The page paths a sitemap file lists, whatever origin its addresses carry. */
export function sitemapPathsOf(xml: string, origin: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => new URL(match[1] ?? '/', origin))
    .map((url) => internalPathOf(`${url.pathname}${url.search}`, origin))
    .filter((path) => path !== null);
}

/** Opens a page and reads its facts; `facts` is `null` when it did not answer `200`. */
export type FetchPage = (path: string) => Promise<{ status: number; facts: PageFacts | null }>;

/**
 * Crawls from `/` and from `listedPaths` (the sitemaps' pages, marked as linked from `sitemap`), at most
 * `maxPages` pages, `parallel` at a time. A page that does not answer `200` is recorded and not read further
 * (a redirect is followed by `fetchPage` and counts as the page it lands on).
 */
export async function crawlSite(options: {
  readonly origin: string;
  readonly fetchPage: FetchPage;
  readonly maxPages: number;
  readonly parallel: number;
  readonly listedPaths?: readonly string[];
}): Promise<Map<string, CrawledPage>> {
  const pages = new Map<string, CrawledPage>();
  const linkedFrom = new Map<string, string[]>([['/', []]]);
  const queue: string[] = ['/'];
  for (const path of options.listedPaths ?? []) {
    if (!linkedFrom.has(path)) {
      linkedFrom.set(path, ['sitemap']);
      queue.push(path);
    }
  }

  async function visit(path: string): Promise<void> {
    const answer = await options.fetchPage(path);
    const sources = linkedFrom.get(path) ?? [];
    if (answer.status !== 200 || answer.facts === null) {
      pages.set(path, {
        path,
        status: answer.status,
        linkedFrom: sources,
        title: '',
        description: '',
        h1Count: 0,
        isNoindex: false,
        breadcrumbLength: null,
        breadcrumbJsonLdLength: null,
      });
      return;
    }
    const { links, ...facts } = readPage(answer.facts, options.origin);
    pages.set(path, { path, status: answer.status, linkedFrom: sources, ...facts });
    for (const link of links) {
      const known = linkedFrom.get(link);
      if (known === undefined) {
        linkedFrom.set(link, [path]);
        queue.push(link);
      } else if (known.length < 3 && !known.includes(path)) {
        known.push(path);
      }
    }
  }

  while (queue.length > 0 && pages.size < options.maxPages) {
    const batch = queue.splice(0, options.parallel);
    await Promise.all(batch.map(visit));
  }
  return pages;
}
