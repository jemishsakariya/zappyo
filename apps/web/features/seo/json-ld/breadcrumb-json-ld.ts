import type { BreadcrumbItem } from '@zappyo/ui';
import type { PublicSeo } from '@zappyo/validation';

import { canonicalUrl } from '../lib/page-metadata';

import { isStructuredDataOn } from './structured-data-switches';
import type { JsonLdNode } from './types';

/**
 * The visible breadcrumb as a `BreadcrumbList`: the same items, names and order. Linked items get their
 * absolute address; the last item (the page itself, plain text on the page) gets the page's own address.
 * Names are the visible labels; a page passes them without decoration (a tag is `Cars`, not `# Cars`).
 */
export function breadcrumbJsonLd(
  items: readonly BreadcrumbItem[],
  origin: string,
  pageUrl: string,
): JsonLdNode {
  const lastIndex = items.length - 1;
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => {
      const listItem = { '@type': 'ListItem', position: index + 1, name: item.label };
      if (index === lastIndex) {
        return { ...listItem, item: pageUrl };
      }
      return item.href === undefined ? listItem : { ...listItem, item: `${origin}${item.href}` };
    }),
  };
}

/**
 * A page's `BreadcrumbList`, or `null` when the page's SEO values turn it off. The last item points at the
 * page's canonical address (its own path, or the admin's canonical path; page 2 and later keep `?page=`).
 * `items` are the visible breadcrumb's, with undecorated names.
 */
export function pageBreadcrumbJsonLd(input: {
  readonly items: readonly BreadcrumbItem[];
  readonly origin: string;
  /** The page's own path, built with `routes`. */
  readonly path: string;
  readonly seo: PublicSeo | null;
  readonly page?: number;
}): JsonLdNode | null {
  if (!isStructuredDataOn(input.seo, 'BreadcrumbList')) {
    return null;
  }
  const pageUrl = canonicalUrl(
    input.origin,
    input.path,
    input.seo?.canonicalPath ?? null,
    input.page ?? 1,
  );
  return breadcrumbJsonLd(input.items, input.origin, pageUrl);
}
