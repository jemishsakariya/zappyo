import { routes } from '@/lib/routes';

import type { JsonLdNode } from './types';

/** The ids that let other nodes point at the site's organization and website. */
export const organizationId = (origin: string): string => `${origin}/#organization`;
export const webSiteId = (origin: string): string => `${origin}/#website`;

export type SiteFacts = {
  siteName: string;
  /** The canonical origin, without a final slash. */
  origin: string;
  /** An absolute address of the logo. */
  logoUrl: string;
  /** The site's social profiles (the social menu). */
  sameAs: readonly string[];
};

/** The organization behind the site, once on every page. */
export function organizationJsonLd({ siteName, origin, logoUrl, sameAs }: SiteFacts): JsonLdNode {
  return {
    '@type': 'Organization',
    '@id': organizationId(origin),
    name: siteName,
    url: `${origin}/`,
    logo: logoUrl,
    ...(sameAs.length === 0 ? {} : { sameAs }),
  };
}

/** The website, with the search box search engines may show: it opens `/search?q=`. */
export function webSiteJsonLd({ siteName, origin }: SiteFacts): JsonLdNode {
  return {
    '@type': 'WebSite',
    '@id': webSiteId(origin),
    name: siteName,
    url: `${origin}/`,
    publisher: { '@id': organizationId(origin) },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${origin}${routes.search()}?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}
