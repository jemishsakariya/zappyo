import type { Metadata } from 'next';

import type { PublicSeo, StaticSeoRouteKey } from '@zappyo/validation';

import { loadSiteSeo, type LoadedSiteSeo } from './load-site-seo';
import { buildPageMetadata, type PageFallback, type PageMetadataInput } from './page-metadata';

/*
 * What each route's `generateMetadata` calls: the site facts are loaded once, then the page's input built.
 */

/** `{text} | {siteName}`: the site's default title pattern, for fallbacks only (the API applies the setting). */
export function siteTitle(text: string, siteName: string): string {
  return `${text} | ${siteName}`;
}

/** The metadata of any page, built from the loaded site facts. */
export async function pageMetadata(
  build: (loaded: LoadedSiteSeo) => PageMetadataInput,
): Promise<Metadata> {
  const loaded = await loadSiteSeo();
  return buildPageMetadata(build(loaded), loaded.site);
}

/**
 * A fixed page with SEO values of its own (home, the lists, FAQ, blog): the API's values for `key`, else
 * the fallback built from the loaded facts.
 */
export function staticRouteMetadata(
  key: StaticSeoRouteKey,
  fallback: (loaded: LoadedSiteSeo) => PageFallback,
  page = 1,
): Promise<Metadata> {
  return pageMetadata((loaded) => ({
    seo: loaded.staticRoutes[key] ?? null,
    fallback: fallback(loaded),
    page,
  }));
}

/**
 * A page search engines must not index: personal and account pages (`noindex, nofollow`), search and the
 * 404 (`noindex, follow`, no canonical). Its title gets the site's pattern.
 */
export function unindexedPageMetadata(page: {
  readonly title: string;
  readonly description: string;
  /** `null`: no canonical (search, the 404). */
  readonly path: string | null;
  /** Whether crawlers may follow its links (search and the 404: yes). */
  readonly follow: boolean;
}): Promise<Metadata> {
  return pageMetadata((loaded) => ({
    seo: null,
    fallback: {
      title: siteTitle(page.title, loaded.site.siteName),
      description: page.description,
      path: page.path ?? '/',
    },
    robots: { index: false, follow: page.follow },
    canonical: page.path !== null,
  }));
}

/** A fixed page's final SEO values from the SEO settings, or `null` when the admins set none. */
export async function staticRouteSeo(key: StaticSeoRouteKey): Promise<PublicSeo | null> {
  return (await loadSiteSeo()).staticRoutes[key] ?? null;
}
