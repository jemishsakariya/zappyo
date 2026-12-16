import { describe, expect, it } from 'vitest';

import {
  checkMove,
  checkNewCategory,
  descendantsOf,
  inTreeOrder,
  isCompleteSiblingList,
  type TreeNode,
} from './categories.rules.js';

function node(id: string, parentId: string | null, sortOrder = 0): TreeNode {
  return { id, parentId, sortOrder, name: id };
}

// action ─ racing ─ cars
// puzzle
const TREE = [
  node('puzzle', null, 1),
  node('action', null, 0),
  node('racing', 'action'),
  node('cars', 'racing'),
];

describe('inTreeOrder', () => {
  it('lists parents before children, siblings by sort order, with depths', () => {
    expect(inTreeOrder(TREE).map(({ node: n, depth }) => `${n.id}:${String(depth)}`)).toEqual([
      'action:1',
      'racing:2',
      'cars:3',
      'puzzle:1',
    ]);
  });
});

describe('checkNewCategory', () => {
  it('allows a top-level category and children down to the third level', () => {
    expect(checkNewCategory(null, TREE)).toBeNull();
    expect(checkNewCategory('action', TREE)).toBeNull();
    expect(checkNewCategory('racing', TREE)).toBeNull();
  });

  it('refuses a fourth level and an unknown parent', () => {
    expect(checkNewCategory('cars', TREE)).toBe('TOO_DEEP');
    expect(checkNewCategory('missing', TREE)).toBe('PARENT_NOT_FOUND');
  });
});

describe('checkMove', () => {
  it('refuses moving a category under itself or under its own descendant', () => {
    expect(checkMove('action', 'action', TREE)).toBe('CYCLE');
    expect(checkMove('action', 'cars', TREE)).toBe('CYCLE');
    expect(checkMove('action', 'racing', TREE)).toBe('CYCLE');
  });

  it('counts the levels under the moved category', () => {
    // racing has one level under it: under puzzle it would end at depth 3, which is allowed.
    expect(checkMove('racing', 'puzzle', TREE)).toBeNull();
    // action has two levels under it: under puzzle it would reach depth 4.
    expect(checkMove('action', 'puzzle', TREE)).toBe('TOO_DEEP');
    expect(checkMove('cars', null, TREE)).toBeNull();
  });

  it('refuses an unknown parent', () => {
    expect(checkMove('puzzle', 'missing', TREE)).toBe('PARENT_NOT_FOUND');
  });
});

describe('isCompleteSiblingList', () => {
  it('needs every child of the parent once and nothing else', () => {
    expect(isCompleteSiblingList(null, ['puzzle', 'action'], TREE)).toBe(true);
    expect(isCompleteSiblingList(null, ['puzzle'], TREE)).toBe(false);
    expect(isCompleteSiblingList(null, ['puzzle', 'action', 'racing'], TREE)).toBe(false);
    expect(isCompleteSiblingList(null, ['puzzle', 'puzzle'], TREE)).toBe(false);
    expect(isCompleteSiblingList('action', ['racing'], TREE)).toBe(true);
  });
});

describe('descendantsOf', () => {
  it('lists every category under one, children before their own children', () => {
    expect(descendantsOf('action', TREE).map((found) => found.id)).toEqual(['racing', 'cars']);
    expect(descendantsOf('racing', TREE).map((found) => found.id)).toEqual(['cars']);
  });

  it('lists nothing under a category without children or an unknown one', () => {
    expect(descendantsOf('puzzle', TREE)).toEqual([]);
    expect(descendantsOf('unknown', TREE)).toEqual([]);
  });
});
