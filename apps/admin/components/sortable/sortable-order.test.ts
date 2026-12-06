import { describe, expect, it } from 'vitest';

import {
  applyTreeMove,
  familyOf,
  flattenTree,
  moveInList,
  projectTreeMove,
  treeStepMoves,
  type TreeItem,
  type TreePlace,
} from './sortable-order';

describe('moveInList', () => {
  it('moves an item up and down, counting places without it', () => {
    expect(moveInList(['a', 'b', 'c', 'd'], 'c', 0)).toEqual(['c', 'a', 'b', 'd']);
    expect(moveInList(['a', 'b', 'c', 'd'], 'a', 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveInList(['a', 'b', 'c'], 'a', 9)).toEqual(['b', 'c', 'a']);
    expect(moveInList(['a', 'b', 'c'], 'c', -1)).toEqual(['c', 'a', 'b']);
  });

  it('changes nothing for an unknown id', () => {
    expect(moveInList(['a', 'b'], 'x', 0)).toEqual(['a', 'b']);
  });
});

/** Action (with Shooter and Platform), Puzzle, Racing (with Cars). */
const TREE: TreeItem[] = [
  { id: 'action', parentId: null },
  { id: 'puzzle', parentId: null },
  { id: 'shooter', parentId: 'action' },
  { id: 'racing', parentId: null },
  { id: 'platform', parentId: 'action' },
  { id: 'cars', parentId: 'racing' },
];

const order = (items: readonly TreeItem[]): string[] =>
  flattenTree(items).map((item) => `${'-'.repeat(item.depth)}${item.id}`);

describe('flattenTree', () => {
  it('puts each parent before its children, keeping the given order', () => {
    expect(order(TREE)).toEqual(['action', '-shooter', '-platform', 'puzzle', 'racing', '-cars']);
  });

  it('draws deeper levels, and an item whose parent is missing or that is in a loop at the top level', () => {
    const items: TreeItem[] = [
      { id: 'a', parentId: null },
      { id: 'b', parentId: 'gone' },
      { id: 'c', parentId: 'a' },
      { id: 'd', parentId: 'c' },
      { id: 'e', parentId: 'f' },
      { id: 'f', parentId: 'e' },
    ];
    expect(order(items)).toEqual(['a', '-c', '--d', 'b', 'e', '-f']);
    expect(flattenTree(items).find((item) => item.id === 'b')?.parentId).toBeNull();
    // In the given order, not after the items that really are at the top level.
    expect(
      order([
        { id: 'b', parentId: 'gone' },
        { id: 'a', parentId: null },
      ]),
    ).toEqual(['b', 'a']);
  });
});

describe('projectTreeMove', () => {
  const flat = flattenTree(TREE);

  it('places an item at the top level or under the item above', () => {
    // Puzzle after Platform: under Action, or at the top level.
    expect(projectTreeMove(flat, 'puzzle', 3, 1, 2)).toEqual({ depth: 1, parentId: 'action' });
    expect(projectTreeMove(flat, 'puzzle', 3, 0, 2)).toEqual({ depth: 0, parentId: null });
    // Directly under Racing: a child of Racing.
    expect(projectTreeMove(flat, 'puzzle', 4, 1, 2)).toEqual({ depth: 1, parentId: 'racing' });
  });

  it('keeps an item at the top level at the very top', () => {
    expect(projectTreeMove(flat, 'puzzle', 0, 1, 2)).toEqual({ depth: 0, parentId: null });
  });

  it('makes an item placed just above a child a child too', () => {
    // Between Action and Shooter.
    expect(projectTreeMove(flat, 'puzzle', 1, 0, 2)).toEqual({ depth: 1, parentId: 'action' });
  });

  it('never gives an item with children a parent, and refuses a place inside another family', () => {
    // Racing after Puzzle: stays at the top level.
    expect(projectTreeMove(flat, 'racing', 4, 1, 2)).toEqual({ depth: 0, parentId: null });
    // Racing between Action and Shooter: no allowed depth.
    expect(projectTreeMove(flat, 'racing', 1, 0, 2)).toBeNull();
  });

  it('knows nothing of an unknown id', () => {
    expect(projectTreeMove(flat, 'gone', 0, 0, 2)).toBeNull();
  });
});

/** Action > Shooter > Sniper; Action > Platform; Puzzle; Racing > Cars. */
const DEEP: TreeItem[] = [
  { id: 'action', parentId: null },
  { id: 'shooter', parentId: 'action' },
  { id: 'sniper', parentId: 'shooter' },
  { id: 'platform', parentId: 'action' },
  { id: 'puzzle', parentId: null },
  { id: 'racing', parentId: null },
  { id: 'cars', parentId: 'racing' },
];

describe('three levels', () => {
  const flat = flattenTree(DEEP);

  it('nests one level under the item above, at most', () => {
    // Platform right after Sniper: under Sniper would be a fourth level, so under Shooter.
    expect(projectTreeMove(flat, 'platform', 3, 3, 3)).toEqual({ depth: 2, parentId: 'shooter' });
    // Puzzle right after Platform: under Platform, under Action or at the top level.
    expect(projectTreeMove(flat, 'puzzle', 4, 2, 3)).toEqual({ depth: 2, parentId: 'platform' });
    expect(projectTreeMove(flat, 'puzzle', 4, 1, 3)).toEqual({ depth: 1, parentId: 'action' });
    expect(projectTreeMove(flat, 'puzzle', 4, -1, 3)).toEqual({ depth: 0, parentId: null });
  });

  it('keeps an item and its descendants within the levels', () => {
    // Racing (with Cars) after Puzzle can go one level down, not two.
    expect(projectTreeMove(flat, 'racing', 5, 2, 3)).toEqual({ depth: 1, parentId: 'puzzle' });
    // Action has three levels already, so it stays at the top.
    expect(projectTreeMove(flat, 'action', 5, 1, 3)).toEqual({ depth: 0, parentId: null });
    // Racing between Shooter and Sniper would have to be third, with Cars as a fourth level.
    expect(projectTreeMove(flat, 'racing', 2, 2, 3)).toBeNull();
  });

  it('moves an item with all its descendants', () => {
    const result = applyTreeMove(DEEP, 'shooter', 3, 1, 3);
    expect(result === null ? null : order(result.items)).toEqual([
      'action',
      '-platform',
      'puzzle',
      '-shooter',
      '--sniper',
      'racing',
      '-cars',
    ]);
    expect(result?.move).toEqual({
      id: 'shooter',
      fromParentId: 'action',
      parentId: 'puzzle',
      orderedIds: ['shooter'],
    });
    expect(familyOf(flat, 'shooter').map((item) => item.id)).toEqual(['shooter', 'sniper']);
    expect(familyOf(flat, 'gone')).toEqual([]);
  });

  it('offers the row menu moves the levels allow', () => {
    const platform = treeStepMoves(flat, 'platform', 3);
    const after = (place: TreePlace | null): string[] | null => {
      const result =
        place === null ? null : applyTreeMove(DEEP, 'platform', place.toIndex, place.depth, 3);
      return result === null ? null : order(result.items);
    };
    expect(after(platform.into)).toEqual([
      'action',
      '-shooter',
      '--sniper',
      '--platform',
      'puzzle',
      'racing',
      '-cars',
    ]);
    expect(after(platform.up)).toEqual([
      'action',
      '-platform',
      '-shooter',
      '--sniper',
      'puzzle',
      'racing',
      '-cars',
    ]);
    expect(after(platform.out)).toEqual([
      'action',
      '-shooter',
      '--sniper',
      'platform',
      'puzzle',
      'racing',
      '-cars',
    ]);
    // Sniper has no sibling above it, and Action already has three levels; Racing can go under Puzzle.
    expect(treeStepMoves(flat, 'sniper', 3).into).toBeNull();
    expect(treeStepMoves(flat, 'racing', 3).into).toEqual({ toIndex: 5, depth: 1 });
    expect(treeStepMoves(flat, 'action', 3).into).toBeNull();
  });
});

describe('applyTreeMove', () => {
  it('reorders within a parent', () => {
    const result = applyTreeMove(TREE, 'platform', 1, 1, 2);
    expect(result === null ? null : order(result.items)).toEqual([
      'action',
      '-platform',
      '-shooter',
      'puzzle',
      'racing',
      '-cars',
    ]);
    expect(result?.move).toEqual({
      id: 'platform',
      fromParentId: 'action',
      parentId: 'action',
      orderedIds: ['platform', 'shooter'],
    });
  });

  it('moves a parent with its children', () => {
    const result = applyTreeMove(TREE, 'action', 3, 0, 2);
    expect(result === null ? null : order(result.items)).toEqual([
      'puzzle',
      'racing',
      '-cars',
      'action',
      '-shooter',
      '-platform',
    ]);
    expect(result?.move.orderedIds).toEqual(['puzzle', 'racing', 'action']);
  });

  it('nests a top-level item and moves a child out', () => {
    const nested = applyTreeMove(TREE, 'puzzle', 4, 1, 2);
    expect(nested?.move).toEqual({
      id: 'puzzle',
      fromParentId: null,
      parentId: 'racing',
      orderedIds: ['puzzle', 'cars'],
    });
    const out = applyTreeMove(TREE, 'cars', 5, 0, 2);
    expect(out?.move).toEqual({
      id: 'cars',
      fromParentId: 'racing',
      parentId: null,
      orderedIds: ['action', 'puzzle', 'racing', 'cars'],
    });
  });

  it('keeps every other field of the items', () => {
    const items = [
      { id: 'a', parentId: null, name: 'A' },
      { id: 'b', parentId: null, name: 'B' },
    ];
    expect(applyTreeMove(items, 'b', 0, 0, 2)?.items).toEqual([
      { id: 'b', parentId: null, name: 'B' },
      { id: 'a', parentId: null, name: 'A' },
    ]);
  });

  it('gives nothing when the place is not allowed or nothing changes', () => {
    expect(applyTreeMove(TREE, 'racing', 1, 0, 2)).toBeNull();
    expect(applyTreeMove(TREE, 'puzzle', 3, 0, 2)).toBeNull();
    expect(applyTreeMove(TREE, 'gone', 0, 0, 2)).toBeNull();
  });
});

describe('treeStepMoves', () => {
  const flat = flattenTree(TREE);
  const after = (id: string, place: TreePlace | null): string[] | null => {
    if (place === null) {
      return null;
    }
    const result = applyTreeMove(TREE, id, place.toIndex, place.depth, 2);
    return result === null ? null : order(result.items);
  };

  it('moves a top-level item up and down past whole families', () => {
    const moves = treeStepMoves(flat, 'puzzle', 2);
    expect(after('puzzle', moves.up)).toEqual([
      'puzzle',
      'action',
      '-shooter',
      '-platform',
      'racing',
      '-cars',
    ]);
    expect(after('puzzle', moves.down)).toEqual([
      'action',
      '-shooter',
      '-platform',
      'racing',
      '-cars',
      'puzzle',
    ]);
    expect(after('puzzle', moves.into)).toEqual([
      'action',
      '-shooter',
      '-platform',
      '-puzzle',
      'racing',
      '-cars',
    ]);
    expect(moves.out).toBeNull();
  });

  it('moves a child among its siblings and out of its parent', () => {
    const moves = treeStepMoves(flat, 'shooter', 2);
    expect(moves.up).toBeNull();
    expect(after('shooter', moves.down)).toEqual([
      'action',
      '-platform',
      '-shooter',
      'puzzle',
      'racing',
      '-cars',
    ]);
    expect(after('shooter', moves.out)).toEqual([
      'action',
      '-platform',
      'shooter',
      'puzzle',
      'racing',
      '-cars',
    ]);
    expect(moves.into).toBeNull();
    expect(treeStepMoves(flat, 'platform', 2).down).toBeNull();
  });

  it('never nests an item with children, and offers nothing at the ends or for an unknown id', () => {
    expect(treeStepMoves(flat, 'racing', 2).into).toBeNull();
    expect(treeStepMoves(flat, 'action', 2).up).toBeNull();
    expect(treeStepMoves(flat, 'action', 2).into).toBeNull();
    expect(treeStepMoves(flat, 'racing', 2).down).toBeNull();
    expect(treeStepMoves(flat, 'gone', 2)).toEqual({ up: null, down: null, into: null, out: null });
  });
});
