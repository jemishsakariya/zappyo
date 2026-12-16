/**
 * Where each menu item leads now (P4-BE-11). A path or an https address leads where it says. A category,
 * page or collection item leads to the item's current path (`publicPaths`), so a renamed item's link
 * follows its new slug; it leads nowhere (`href: null`) while the public cannot see the item: a hidden
 * category or one under a hidden parent, a page or collection that is not published.
 */
import { publicPaths, type NavigationLinkType } from '@zappyo/validation';

import type { PublicCategoriesService } from '../categories/categories.public-service.js';
import type { Database, LinkTargetRow, NavigationRepository } from './navigation.repository.js';

export interface ResolvedLink {
  href: string | null;
  /** The category's, page's or collection's name; `null` for a path or an address. */
  targetName: string | null;
}

export type LinkOf = (item: { linkType: NavigationLinkType; target: string }) => ResolvedLink;

export interface LinkResolver {
  /** Loads the targets of these items at once and answers where each leads. */
  load(
    client: Database,
    items: ReadonlyArray<{ linkType: NavigationLinkType; target: string }>,
  ): Promise<LinkOf>;
}

function idsOf(
  items: ReadonlyArray<{ linkType: NavigationLinkType; target: string }>,
  linkType: NavigationLinkType,
): string[] {
  return [
    ...new Set(items.filter((item) => item.linkType === linkType).map((item) => item.target)),
  ];
}

function byId(rows: readonly LinkTargetRow[]): Map<string, LinkTargetRow> {
  return new Map(rows.map((row) => [row.id, row]));
}

export function createLinkResolver({
  repository,
  publicCategories,
}: {
  repository: Pick<NavigationRepository, 'findTargets'>;
  publicCategories: Pick<PublicCategoriesService, 'listTreeWithIds'>;
}): LinkResolver {
  return {
    async load(client, items) {
      const categoryIds = idsOf(items, 'CATEGORY');
      const [targets, tree] = await Promise.all([
        repository.findTargets(client, {
          categoryIds,
          pageIds: idsOf(items, 'PAGE'),
          collectionIds: idsOf(items, 'COLLECTION'),
        }),
        categoryIds.length === 0 ? Promise.resolve([]) : publicCategories.listTreeWithIds(),
      ]);
      const visibleCategoryIds = new Set(tree.map((entry) => entry.id));
      const categories = byId(targets.categories);
      const pages = byId(targets.pages);
      const collections = byId(targets.collections);

      function linkTo(
        row: LinkTargetRow | undefined,
        isPublic: boolean,
        path: (slug: string) => string,
      ): ResolvedLink {
        if (row === undefined) {
          return { href: null, targetName: null };
        }
        return { href: isPublic ? path(row.slug) : null, targetName: row.name };
      }

      return ({ linkType, target }) => {
        switch (linkType) {
          case 'INTERNAL_PATH':
          case 'EXTERNAL':
            return { href: target, targetName: null };
          case 'CATEGORY':
            return linkTo(categories.get(target), visibleCategoryIds.has(target), (slug) =>
              publicPaths.category(slug),
            );
          case 'PAGE': {
            const page = pages.get(target);
            return linkTo(page, page?.isPublished === true, (slug) => publicPaths.cmsPage(slug));
          }
          case 'COLLECTION': {
            const collection = collections.get(target);
            return linkTo(collection, collection?.isPublished === true, (slug) =>
              publicPaths.collection(slug),
            );
          }
        }
      };
    },
  };
}
