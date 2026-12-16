import type { BreadcrumbItem } from '@zappyo/ui';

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
