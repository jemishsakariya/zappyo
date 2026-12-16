/**
 * The category tree rules (kyp/backend/database-design.md section 5): at most `CATEGORY_MAX_DEPTH` levels and
 * no cycles. Pure functions over the list of categories, so they are tested without a database.
 */
import { CATEGORY_MAX_DEPTH } from '@zappyo/validation';

export interface TreeNode {
  id: string;
  parentId: string | null;
  sortOrder: number;
  name: string;
}

export type TreeProblem = 'CYCLE' | 'TOO_DEEP' | 'PARENT_NOT_FOUND';

function childrenByParent<Node extends TreeNode>(
  nodes: readonly Node[],
): Map<string | null, Node[]> {
  const children = new Map<string | null, Node[]>();
  for (const node of nodes) {
    const siblings = children.get(node.parentId) ?? [];
    siblings.push(node);
    children.set(node.parentId, siblings);
  }
  for (const siblings of children.values()) {
    siblings.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }
  return children;
}

/**
 * The categories in tree order (each parent followed by its children, siblings by `sortOrder` then name),
 * each with its depth (1 for a top-level category). A node whose parent is missing is not reached.
 */
export function inTreeOrder<Node extends TreeNode>(
  nodes: readonly Node[],
): Array<{ node: Node; depth: number }> {
  const children = childrenByParent(nodes);
  const ordered: Array<{ node: Node; depth: number }> = [];
  const visit = (parentId: string | null, depth: number): void => {
    for (const node of children.get(parentId) ?? []) {
      ordered.push({ node, depth });
      visit(node.id, depth + 1);
    }
  };
  visit(null, 1);
  return ordered;
}

/** How many levels a node and everything under it take: 1 for a node without children. */
function heightOf(nodeId: string, children: Map<string | null, TreeNode[]>): number {
  const below = (children.get(nodeId) ?? []).map((child) => heightOf(child.id, children));
  return 1 + Math.max(0, ...below);
}

/** The depth of a node (1 at the top), or `null` when its chain of parents is broken or loops. */
function depthOf(nodeId: string, byId: Map<string, TreeNode>): number | null {
  let depth = 0;
  let current: string | null = nodeId;
  const seen = new Set<string>();
  while (current !== null) {
    if (seen.has(current)) {
      return null;
    }
    seen.add(current);
    const node = byId.get(current);
    if (node === undefined) {
      return null;
    }
    depth += 1;
    current = node.parentId;
  }
  return depth;
}

/** Can a new category go under `parentId` (`null`: at the top)? */
export function checkNewCategory(
  parentId: string | null,
  nodes: readonly TreeNode[],
): TreeProblem | null {
  if (parentId === null) {
    return null;
  }
  const parentDepth = depthOf(parentId, new Map(nodes.map((node) => [node.id, node])));
  if (parentDepth === null) {
    return 'PARENT_NOT_FOUND';
  }
  return parentDepth + 1 > CATEGORY_MAX_DEPTH ? 'TOO_DEEP' : null;
}

/** Can `categoryId`, with everything under it, move under `newParentId` (`null`: to the top)? */
export function checkMove(
  categoryId: string,
  newParentId: string | null,
  nodes: readonly TreeNode[],
): TreeProblem | null {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const height = heightOf(categoryId, childrenByParent(nodes));
  if (newParentId === null) {
    return height > CATEGORY_MAX_DEPTH ? 'TOO_DEEP' : null;
  }
  if (!byId.has(newParentId)) {
    return 'PARENT_NOT_FOUND';
  }
  // Walk up from the new parent: meeting the category itself means it would sit under its own child.
  let current: string | null = newParentId;
  while (current !== null) {
    if (current === categoryId) {
      return 'CYCLE';
    }
    current = byId.get(current)?.parentId ?? null;
  }
  const parentDepth = depthOf(newParentId, byId);
  if (parentDepth === null) {
    return 'PARENT_NOT_FOUND';
  }
  return parentDepth + height > CATEGORY_MAX_DEPTH ? 'TOO_DEEP' : null;
}

/** True when `orderedIds` names every child of the parent exactly once, and nothing else. */
export function isCompleteSiblingList(
  parentId: string | null,
  orderedIds: readonly string[],
  nodes: readonly TreeNode[],
): boolean {
  const siblings = nodes.filter((node) => node.parentId === parentId).map((node) => node.id);
  return (
    siblings.length === orderedIds.length &&
    new Set(orderedIds).size === orderedIds.length &&
    orderedIds.every((id) => siblings.includes(id))
  );
}

/**
 * Everything under `categoryId` (children, their children, …), in tree order. Their pages show the category
 * in their breadcrumb and are public only while it is visible, so a change to its name, slug, visibility or
 * place refreshes them too (kyp/backend/caching.md section 6).
 */
export function descendantsOf<Node extends TreeNode>(
  categoryId: string,
  nodes: readonly Node[],
): Node[] {
  const children = childrenByParent(nodes);
  const found: Node[] = [];
  const visit = (parentId: string): void => {
    for (const child of children.get(parentId) ?? []) {
      found.push(child);
      visit(child.id);
    }
  };
  visit(categoryId);
  return found;
}
