'use client';

import { useState, type JSX } from 'react';

import { Checkbox } from '@zappyo/ui';

import { ApiError } from '@/services/api-error';
import { SortableList, SortableTree, type TreeMove } from '@/components/sortable';

/*
 * The sortable list and tree (P2-AD-01) on make-believe data, for review and the browser tests. Saves
 * take a moment; "Fail the next save" makes the next one fail, to show the snap back.
 */

type Section = { id: string; name: string };
type Category = { id: string; parentId: string | null; name: string };

const SECTIONS: Section[] = [
  { id: 'new', name: 'New games' },
  { id: 'popular', name: 'Popular games' },
  { id: 'puzzle', name: 'Puzzle picks' },
  { id: 'racing', name: 'Racing picks' },
];

const CATEGORIES: Category[] = [
  { id: 'action', parentId: null, name: 'Action' },
  { id: 'shooter', parentId: 'action', name: 'Shooter' },
  { id: 'platform', parentId: 'action', name: 'Platform' },
  { id: 'puzzle', parentId: null, name: 'Puzzle' },
  { id: 'racing', parentId: null, name: 'Racing' },
  { id: 'cars', parentId: 'racing', name: 'Cars' },
];

const SAVE_FAILED = new ApiError({
  status: 503,
  code: 'SERVICE_UNAVAILABLE',
  message: 'The order could not be saved right now. Please try again.',
  requestId: 'req-gallery-sort',
});

export function SortableDemo(): JSX.Element {
  const [sections, setSections] = useState(SECTIONS);
  const [categories, setCategories] = useState(CATEGORIES);
  const [lastMove, setLastMove] = useState('none');
  const [failNext, setFailNext] = useState(false);

  /** Waits like a request, then fails once if asked to. */
  async function pretendToSave(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 150));
    if (failNext) {
      setFailNext(false);
      throw SAVE_FAILED;
    }
  }

  async function saveSections(orderedIds: string[]): Promise<void> {
    await pretendToSave();
    setSections(orderedIds.flatMap((id) => sections.filter((section) => section.id === id)));
  }

  async function saveMove(move: TreeMove): Promise<void> {
    await pretendToSave();
    setLastMove(`${move.id} in ${move.parentId ?? 'top level'}: ${move.orderedIds.join(', ')}`);
    setCategories((current) => {
      const moved = current.map((category) =>
        category.id === move.id ? { ...category, parentId: move.parentId } : category,
      );
      const siblings = move.orderedIds.flatMap((id) =>
        moved.filter((category) => category.id === id),
      );
      const others = moved.filter((category) => !move.orderedIds.includes(category.id));
      return [...siblings, ...others];
    });
  }

  return (
    <div id="sortable-demo" className="flex flex-col gap-6">
      <label className="flex items-center gap-2 text-body-sm">
        <Checkbox
          checked={failNext}
          onChange={(event) => {
            setFailNext(event.target.checked);
          }}
        />
        Fail the next save
      </label>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h3 className="text-title-small">Homepage sections</h3>
          <SortableList
            label="Homepage sections"
            items={sections}
            getId={(section) => section.id}
            getLabel={(section) => section.name}
            onReorder={saveSections}
            renderItem={(section) => <span className="text-body-sm">{section.name}</span>}
          />
          <p className="text-body-sm text-mute">
            Saved order: {sections.map((section) => section.name).join(', ')}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="text-title-small">Categories</h3>
          <SortableTree
            label="Categories"
            items={categories}
            maxLevels={3}
            getLabel={(category) => category.name}
            onMove={saveMove}
            renderItem={(category) => <span className="text-body-sm">{category.name}</span>}
          />
          <p className="text-body-sm text-mute">Last saved move: {lastMove}</p>
        </div>
      </div>
    </div>
  );
}
