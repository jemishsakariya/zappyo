import type { PublicCategoryListItem } from '@zappyo/validation';

import { routes } from '@/lib/routes';
import { logServerWarning } from '@/lib/server-log';
import { listCategories } from '@/services/categories.service';

import type { SidebarCategory } from './navigation';

/**
 * The sidebar shows the top-level categories, in the order admins gave the tree (P3-FE-06 plan note): the
 * API has no separate "show in the sidebar" choice, and a sub-category is reached from its parent's page.
 */
export function sidebarCategoriesFrom(
  categories: readonly PublicCategoryListItem[],
): SidebarCategory[] {
  return categories
    .filter((category) => category.depth === 1)
    .map((category) => ({
      name: category.name,
      href: routes.category(category.slug),
      colorHue: category.colorHue,
      gamesCount: category.gamesCount,
    }));
}

/**
 * The sidebar's categories. If the API cannot answer, the group is left out, so the shell never stops a
 * page from rendering.
 */
export async function loadSidebarCategories(): Promise<SidebarCategory[]> {
  try {
    return sidebarCategoriesFrom(await listCategories());
  } catch (error) {
    logServerWarning('The sidebar categories could not be loaded.', {
      error: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}
