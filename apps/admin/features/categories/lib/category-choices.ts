import { CATEGORY_MAX_DEPTH, type AdminCategory } from '@zappyo/validation';

import type { FieldOption } from '@/components/form';

/*
 * The categories a choice may offer (kyp/adminpanel/screens.md): the parents in the category form, and the
 * categories that can take over another's games on delete or merge. The API refuses the rest too
 * (`CATEGORY_CYCLE`, `CATEGORY_TOO_DEEP`); the panel does not offer them at all.
 */

type TreeCategory = Pick<AdminCategory, 'id' | 'name' | 'parentId' | 'depth'>;

/** The category and every category under it, at any level. */
export function subtreeIds(tree: readonly TreeCategory[], rootId: string): Set<string> {
  const ids = new Set([rootId]);
  // Tree order lists a parent before its children, so one pass finds every descendant.
  for (const category of tree) {
    if (category.parentId !== null && ids.has(category.parentId)) {
      ids.add(category.id);
    }
  }
  return ids;
}

/** How many levels the category and its subcategories take: 1 without subcategories. */
export function subtreeLevels(tree: readonly TreeCategory[], rootId: string): number {
  const root = tree.find((category) => category.id === rootId);
  if (root === undefined) {
    return 1;
  }
  const ids = subtreeIds(tree, rootId);
  const deepest = Math.max(
    ...tree.filter((category) => ids.has(category.id)).map((category) => category.depth),
  );
  return deepest - root.depth + 1;
}

/** "Action / Shooter": the names from the top level down, so a parent is clear in a flat list. */
export function categoryPath(tree: readonly TreeCategory[], categoryId: string): string {
  const byId = new Map(tree.map((category) => [category.id, category]));
  const names: string[] = [];
  let current = byId.get(categoryId);
  while (current !== undefined && names.length < CATEGORY_MAX_DEPTH) {
    names.unshift(current.name);
    current = current.parentId === null ? undefined : byId.get(current.parentId);
  }
  return names.join(' / ');
}

/**
 * The categories the edited one may go under, in tree order: never itself or one of its own
 * subcategories, and only where it and its subcategories still fit in `CATEGORY_MAX_DEPTH` levels. For a
 * new category (`editedId` null) that is every category above the last level.
 */
export function parentOptions(
  tree: readonly TreeCategory[],
  editedId: string | null,
): FieldOption[] {
  const excluded = editedId === null ? new Set<string>() : subtreeIds(tree, editedId);
  const levels = editedId === null ? 1 : subtreeLevels(tree, editedId);
  return tree
    .filter((category) => !excluded.has(category.id))
    .filter((category) => category.depth + levels <= CATEGORY_MAX_DEPTH)
    .map((category) => ({ value: category.id, label: categoryPath(tree, category.id) }));
}

/** How many subcategories sit directly under the category. */
export function childCount(tree: readonly TreeCategory[], categoryId: string): number {
  return tree.filter((category) => category.parentId === categoryId).length;
}

/**
 * The categories that can receive another's games (on delete or merge), in tree order and by path: any
 * category except it and its own subcategories, at any level.
 */
export function receivingOptions(tree: readonly TreeCategory[], sourceId: string): FieldOption[] {
  const excluded = subtreeIds(tree, sourceId);
  return tree
    .filter((category) => !excluded.has(category.id))
    .map((category) => ({ value: category.id, label: categoryPath(tree, category.id) }));
}
