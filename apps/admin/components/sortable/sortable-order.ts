/*
 * The ordering rules behind SortableList and SortableTree (kyp/adminpanel/ui-ux.md section 9, decision
 * AD-0008), with no React and no browser, so mouse and keyboard moves follow the same tested rules.
 *
 * A tree has at most `maxLevels` levels (categories: three, CATEGORY_MAX_DEPTH). It is drawn flat, each
 * item followed by its descendants, and a move is "this item, at this place in the flat list, at this
 * depth". The item's descendants always move with it. Rules:
 * - an item may go at most one level deeper than the item above it;
 * - an item placed just above a deeper item must be as deep, or it would take that item from its parent;
 * - the item and its descendants must stay within `maxLevels`;
 * - an item's parent is the nearest item above it that is one level higher.
 */

/** Moves the item with `id` to `toIndex` (counted in the list without it). Unknown ids change nothing. */
export function moveInList(ids: readonly string[], id: string, toIndex: number): string[] {
  const from = ids.indexOf(id);
  if (from === -1) {
    return [...ids];
  }
  const rest = ids.filter((each) => each !== id);
  const index = Math.max(0, Math.min(toIndex, rest.length));
  return [...rest.slice(0, index), id, ...rest.slice(index)];
}

/** One item of a tree. */
export type TreeItem = {
  id: string;
  /** `null` at the top level. */
  parentId: string | null;
};

/**
 * A tree item as drawn: its depth (0 at the top level) and its parent as drawn, which is `null` for an item
 * whose parent is missing.
 */
export type FlatTreeItem<Item extends TreeItem = TreeItem> = Item & { depth: number };

/**
 * The tree as drawn: each item followed by its descendants, siblings in the given order. An item whose
 * parent is missing, or that is part of a loop, is shown at the top level, so nothing is ever hidden.
 */
export function flattenTree<Item extends TreeItem>(items: readonly Item[]): FlatTreeItem<Item>[] {
  const ids = new Set(items.map((item) => item.id));
  const childrenOf = new Map<string | null, Item[]>();
  for (const item of items) {
    const parentId = item.parentId !== null && ids.has(item.parentId) ? item.parentId : null;
    childrenOf.set(parentId, [...(childrenOf.get(parentId) ?? []), item]);
  }
  const flat: FlatTreeItem<Item>[] = [];
  const drawn = new Set<string>();
  const draw = (item: Item, depth: number, parentId: string | null): void => {
    if (drawn.has(item.id)) {
      return;
    }
    drawn.add(item.id);
    flat.push({ ...item, parentId, depth });
    for (const child of childrenOf.get(item.id) ?? []) {
      draw(child, depth + 1, item.id);
    }
  };
  for (const item of childrenOf.get(null) ?? []) {
    draw(item, 0, null);
  }
  for (const item of items) {
    draw(item, 0, null);
  }
  return flat;
}

/** The item with `id` followed by its descendants, as they sit in `flat`; empty for an unknown id. */
export function familyOf<Item extends TreeItem>(
  flat: readonly FlatTreeItem<Item>[],
  id: string,
): FlatTreeItem<Item>[] {
  const start = flat.findIndex((item) => item.id === id);
  const head = flat[start];
  if (head === undefined) {
    return [];
  }
  const end = flat.findIndex((item, index) => index > start && item.depth <= head.depth);
  return flat.slice(start, end === -1 ? flat.length : end);
}

/** The flat list without the item with `id` and its descendants. */
function withoutFamily<Item extends TreeItem>(
  flat: readonly FlatTreeItem<Item>[],
  id: string,
): FlatTreeItem<Item>[] {
  const family = new Set(familyOf(flat, id).map((item) => item.id));
  return flat.filter((item) => !family.has(item.id));
}

/** Where an item would land: its depth and parent. */
export type TreeProjection = { depth: number; parentId: string | null };

/**
 * Where `id` lands when placed at `toIndex` of the flat list without it and its descendants, asking for
 * `wantedDepth`. The depth is kept within what the neighbours and `maxLevels` allow; `null` when no depth
 * is allowed there.
 */
export function projectTreeMove(
  flat: readonly FlatTreeItem[],
  id: string,
  toIndex: number,
  wantedDepth: number,
  maxLevels: number,
): TreeProjection | null {
  const family = familyOf(flat, id);
  const moving = family[0];
  if (moving === undefined) {
    return null;
  }
  const height = Math.max(...family.map((item) => item.depth)) - moving.depth;
  const rest = withoutFamily(flat, id);
  const index = Math.max(0, Math.min(toIndex, rest.length));
  const previous = rest[index - 1];
  const next = rest[index];
  const maxDepth = Math.min(
    previous === undefined ? 0 : previous.depth + 1,
    maxLevels - 1 - height,
  );
  const minDepth = next?.depth ?? 0;
  if (minDepth > maxDepth) {
    return null;
  }
  const depth = Math.max(minDepth, Math.min(wantedDepth, maxDepth));
  const parent = rest
    .slice(0, index)
    .reverse()
    .find((item) => item.depth === depth - 1);
  return { depth, parentId: depth === 0 || parent === undefined ? null : parent.id };
}

/** The result of a tree move, for saving: the item's new parent and that parent's children in order. */
export type TreeMove = {
  id: string;
  /** The parent before the move. */
  fromParentId: string | null;
  parentId: string | null;
  /** The new parent's children (the top-level items when `parentId` is `null`), in their new order. */
  orderedIds: string[];
};

const shape = (flat: readonly FlatTreeItem[]): string =>
  flat.map((item) => `${item.id}:${String(item.parentId)}`).join(',');

/**
 * Applies a move and returns the new items (in drawn order) and the move to save. `null` when the place is
 * not allowed or nothing changes.
 */
export function applyTreeMove<Item extends TreeItem>(
  items: readonly Item[],
  id: string,
  toIndex: number,
  wantedDepth: number,
  maxLevels: number,
): { items: Item[]; move: TreeMove } | null {
  const flat = flattenTree(items);
  const projection = projectTreeMove(flat, id, toIndex, wantedDepth, maxLevels);
  const moving = items.find((item) => item.id === id);
  if (projection === null || moving === undefined) {
    return null;
  }
  const rest = withoutFamily(flat, id);
  const index = Math.max(0, Math.min(toIndex, rest.length));
  const placed = [...rest.slice(0, index), ...familyOf(flat, id), ...rest.slice(index)];
  const byId = new Map(items.map((item) => [item.id, item]));
  const nextItems: Item[] = placed.flatMap((each) => {
    const original = byId.get(each.id);
    if (original === undefined) {
      return [];
    }
    return [each.id === id ? { ...original, parentId: projection.parentId } : original];
  });
  const nextFlat = flattenTree(nextItems);
  if (shape(nextFlat) === shape(flat)) {
    return null;
  }
  const orderedIds = nextFlat
    .filter((item) => item.parentId === projection.parentId)
    .map((item) => item.id);
  return {
    items: nextItems,
    move: { id, fromParentId: moving.parentId, parentId: projection.parentId, orderedIds },
  };
}

/** A place for `applyTreeMove`: an index in the flat list without the item and its descendants, and a depth. */
export type TreePlace = { toIndex: number; depth: number };

/** The one-step moves a row menu offers for a tree item; `null` where the move is not possible. */
export type TreeStepMoves = {
  /** Before the sibling above. */
  up: TreePlace | null;
  /** After the sibling below (and its descendants). */
  down: TreePlace | null;
  /** Into the sibling above, as its last child. */
  into: TreePlace | null;
  /** Out of its parent, one level up, just after the parent's family. */
  out: TreePlace | null;
};

export function treeStepMoves(
  flat: readonly FlatTreeItem[],
  id: string,
  maxLevels: number,
): TreeStepMoves {
  const moving = flat.find((item) => item.id === id);
  if (moving === undefined) {
    return { up: null, down: null, into: null, out: null };
  }
  const rest = withoutFamily(flat, id);
  /** The place just after `otherId` and its descendants, or just before it. */
  const placeBy = (otherId: string, after: boolean, depth: number): TreePlace | null => {
    const start = rest.findIndex((item) => item.id === otherId);
    const toIndex = start + (after ? familyOf(rest, otherId).length : 0);
    const projection = projectTreeMove(flat, id, toIndex, depth, maxLevels);
    return projection?.depth === depth ? { toIndex, depth } : null;
  };
  const siblings = flat.filter((item) => item.parentId === moving.parentId);
  const position = siblings.indexOf(moving);
  const above = siblings[position - 1];
  const below = siblings[position + 1];
  return {
    up: above === undefined ? null : placeBy(above.id, false, moving.depth),
    down: below === undefined ? null : placeBy(below.id, true, moving.depth),
    into: above === undefined ? null : placeBy(above.id, true, moving.depth + 1),
    out: moving.parentId === null ? null : placeBy(moving.parentId, true, moving.depth - 1),
  };
}
