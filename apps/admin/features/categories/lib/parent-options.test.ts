import { describe, expect, it } from 'vitest';

import { sampleCategory } from '@/test/category-samples';

import { categoryPath, parentOptions, subtreeIds, subtreeLevels } from './parent-options';

/**
 * Action (Shooter (Sniper), Platform), Puzzle, Racing (Cars). Sniper is on the third and last level.
 */
const TREE = [
  sampleCategory({ id: 'action', name: 'Action', depth: 1 }),
  sampleCategory({ id: 'shooter', name: 'Shooter', parentId: 'action', depth: 2 }),
  sampleCategory({ id: 'sniper', name: 'Sniper', parentId: 'shooter', depth: 3 }),
  sampleCategory({ id: 'platform', name: 'Platform', parentId: 'action', depth: 2 }),
  sampleCategory({ id: 'puzzle', name: 'Puzzle', depth: 1 }),
  sampleCategory({ id: 'racing', name: 'Racing', depth: 1 }),
  sampleCategory({ id: 'cars', name: 'Cars', parentId: 'racing', depth: 2 }),
];

const values = (editedId: string | null): string[] =>
  parentOptions(TREE, editedId).map((option) => option.value);

describe('the subtree of a category', () => {
  it('holds the category and every level under it', () => {
    expect([...subtreeIds(TREE, 'action')]).toEqual(['action', 'shooter', 'sniper', 'platform']);
    expect([...subtreeIds(TREE, 'puzzle')]).toEqual(['puzzle']);
  });

  it('counts its levels', () => {
    expect(subtreeLevels(TREE, 'action')).toBe(3);
    expect(subtreeLevels(TREE, 'shooter')).toBe(2);
    expect(subtreeLevels(TREE, 'cars')).toBe(1);
    expect(subtreeLevels(TREE, 'gone')).toBe(1);
  });
});

describe('categoryPath', () => {
  it('names a category from the top level down', () => {
    expect(categoryPath(TREE, 'sniper')).toBe('Action / Shooter / Sniper');
    expect(categoryPath(TREE, 'racing')).toBe('Racing');
    expect(categoryPath(TREE, 'gone')).toBe('');
  });
});

describe('parentOptions', () => {
  it('offers a new category every category above the last level, in tree order, by path', () => {
    expect(parentOptions(TREE, null)).toEqual([
      { value: 'action', label: 'Action' },
      { value: 'shooter', label: 'Action / Shooter' },
      { value: 'platform', label: 'Action / Platform' },
      { value: 'puzzle', label: 'Puzzle' },
      { value: 'racing', label: 'Racing' },
      { value: 'cars', label: 'Racing / Cars' },
    ]);
  });

  it('never offers the category itself or one of its subcategories', () => {
    expect(values('platform')).not.toContain('platform');
    expect(values('shooter')).not.toContain('shooter');
    expect(values('shooter')).not.toContain('sniper');
  });

  it('offers only parents where the category and its subcategories still fit in three levels', () => {
    // Shooter has a level under it: it may go under a top-level category only.
    expect(values('shooter')).toEqual(['action', 'puzzle', 'racing']);
    // Action has three levels: it can only stay at the top.
    expect(values('action')).toEqual([]);
    // A category without subcategories goes anywhere above the last level, but not under itself.
    expect(values('cars')).toEqual(['action', 'shooter', 'platform', 'puzzle', 'racing']);
  });
});
