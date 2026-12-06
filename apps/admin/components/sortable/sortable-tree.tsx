'use client';

import {
  closestCenter,
  DndContext,
  MeasuringStrategy,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import {
  useId,
  useState,
  type FocusEvent,
  type JSX,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import { SortableRow } from './sortable-list';
import {
  applyTreeMove,
  familyOf,
  flattenTree,
  projectTreeMove,
  treeStepMoves,
  type FlatTreeItem,
  type TreeItem,
  type TreeMove,
  type TreePlace,
} from './sortable-order';
import { useSavedOrder } from './use-saved-order';

/*
 * A tree the admin reorders and nests by dragging (categories; kyp/adminpanel/ui-ux.md section 9, decision
 * AD-0008). Drawn flat, each item followed by its descendants, indented. Dragging a row right puts it one
 * level deeper, under the row above; left takes it one level up. An item moves with its descendants and
 * the tree never gets deeper than `maxLevels`. The keyboard is our own: Space picks up, up and down move,
 * right and left change the level, Space drops, Escape cancels.
 */

/** The moves for the row's menu; `null` where the row cannot move that way. */
export type SortableTreeItemControls = {
  /** 0 at the top level. */
  depth: number;
  moveUp: (() => void) | null;
  moveDown: (() => void) | null;
  /** Into the sibling above, as its last child. */
  moveInto: (() => void) | null;
  /** Out of its parent, one level up. */
  moveOut: (() => void) | null;
};

export type SortableTreeProps<Item extends TreeItem> = {
  /** Names the tree for screen readers, for example "Categories". */
  label: string;
  items: readonly Item[];
  /** How many levels the tree may have (categories: `CATEGORY_MAX_DEPTH`, three). */
  maxLevels: number;
  getLabel: (item: Item) => string;
  renderItem: (item: Item, controls: SortableTreeItemControls) => ReactNode;
  /** Saves one move: the new parent and its children in order. A rejected promise snaps the tree back. */
  onMove: (move: TreeMove) => Promise<void>;
  disabled?: boolean;
  className?: string;
};

export const TREE_KEY_HELP =
  'To move an item, press Space on its grip, use the up and down arrow keys to move it, the right arrow to put it under the item above and the left arrow to take it out, then press Space to drop it or Escape to cancel.';

/** How far a row is dragged sideways to change its level, in pixels. */
export const TREE_INDENT_PX = 24;

type Picked = { id: string; place: TreePlace };

/** The flat list without the descendants of `id` (the item itself stays). */
function withoutDescendants(flat: readonly FlatTreeItem[], id: string): FlatTreeItem[] {
  const descendants = new Set(
    familyOf(flat, id)
      .slice(1)
      .map((item) => item.id),
  );
  return flat.filter((item) => !descendants.has(item.id));
}

/** The item's place now: everything above it is outside its family, so its index is its place. */
function placeOf(flat: readonly FlatTreeItem[], id: string): TreePlace | null {
  const toIndex = flat.findIndex((item) => item.id === id);
  const moving = flat[toIndex];
  return moving === undefined ? null : { toIndex, depth: moving.depth };
}

export function SortableTree<Item extends TreeItem>({
  label,
  items,
  maxLevels,
  getLabel,
  renderItem,
  onMove,
  disabled = false,
  className,
}: SortableTreeProps<Item>): JSX.Element {
  const { shown, isSaving, save } = useSavedOrder(items, (list) =>
    list.map((item) => `${item.id}>${String(item.parentId)}`).join('\n'),
  );
  const [picked, setPicked] = useState<Picked | null>(null);
  const [drag, setDrag] = useState<{ id: string; offsetX: number } | null>(null);
  const [message, setMessage] = useState('');
  const instructionsId = useId();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const isLocked = disabled || isSaving;
  const byId = new Map(shown.map((item) => [item.id, item]));
  const nameOf = (id: string | null): string => {
    const item = id === null ? undefined : byId.get(id);
    return item === undefined ? String(id) : getLabel(item);
  };
  const savedFlat = flattenTree(shown);
  const previewItems =
    picked === null
      ? shown
      : (applyTreeMove(shown, picked.id, picked.place.toIndex, picked.place.depth, maxLevels)
          ?.items ?? shown);
  const flat = flattenTree(previewItems);
  // While a parent is dragged, its descendants are hidden: they move with it.
  const rows = drag === null ? flat : withoutDescendants(flat, drag.id);

  /** "Shooter, position 2 of 2 in Action." */
  function describe(id: string, list: readonly FlatTreeItem[]): string {
    const item = list.find((each) => each.id === id);
    if (item === undefined) {
      return nameOf(id);
    }
    const siblings = list.filter((each) => each.parentId === item.parentId);
    const position = `position ${String(siblings.indexOf(item) + 1)} of ${String(siblings.length)}`;
    return item.depth === 0
      ? `${nameOf(id)}, ${position} at the top level`
      : `${nameOf(id)}, ${position} in ${nameOf(item.parentId)}`;
  }

  function commit(id: string, place: TreePlace): void {
    const result = applyTreeMove(shown, id, place.toIndex, place.depth, maxLevels);
    if (result === null) {
      setMessage(`${nameOf(id)} dropped. Nothing changed.`);
      return;
    }
    const { items: next, move } = result;
    setMessage(`${describe(id, flattenTree(next))}. Dropped.`);
    void save(next, () => onMove(move)).then((saved) => {
      if (!saved) {
        setMessage(`The change could not be saved. ${describe(id, savedFlat)}.`);
      }
    });
  }

  function cancel(id: string): void {
    setPicked(null);
    setMessage(`Move cancelled. ${describe(id, savedFlat)}.`);
  }

  /** The next allowed place from `place`, one row up or down, or `null` at the end. */
  function step(id: string, place: TreePlace, direction: -1 | 1): TreePlace | null {
    const restLength = savedFlat.length - familyOf(savedFlat, id).length;
    for (
      let toIndex = place.toIndex + direction;
      toIndex >= 0 && toIndex <= restLength;
      toIndex += direction
    ) {
      const projection = projectTreeMove(savedFlat, id, toIndex, place.depth, maxLevels);
      if (projection !== null) {
        return { toIndex, depth: projection.depth };
      }
    }
    return null;
  }

  /** Where an arrow key takes the picked item: `null` when it cannot go that way, `undefined` for other keys. */
  function placeForKey(key: string, id: string, place: TreePlace): TreePlace | null | undefined {
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      return step(id, place, key === 'ArrowUp' ? -1 : 1);
    }
    if (key === 'ArrowRight' || key === 'ArrowLeft') {
      const projection = projectTreeMove(
        savedFlat,
        id,
        place.toIndex,
        place.depth + (key === 'ArrowRight' ? 1 : -1),
        maxLevels,
      );
      return projection === null || projection.depth === place.depth
        ? null
        : { toIndex: place.toIndex, depth: projection.depth };
    }
    return undefined;
  }

  function onHandleKeyDown(event: KeyboardEvent<HTMLButtonElement>, id: string): void {
    const { key } = event;
    if (picked === null) {
      const place = placeOf(savedFlat, id);
      if ((key === ' ' || key === 'Enter') && !isLocked && place !== null) {
        event.preventDefault();
        setPicked({ id, place });
        setMessage(`Picked up ${describe(id, savedFlat)}. ${TREE_KEY_HELP}`);
      }
      return;
    }
    if (picked.id !== id) {
      return;
    }
    if (key === ' ' || key === 'Enter') {
      event.preventDefault();
      setPicked(null);
      commit(id, picked.place);
      return;
    }
    if (key === 'Escape') {
      event.preventDefault();
      cancel(id);
      return;
    }
    const next = placeForKey(key, id, picked.place);
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    if (next === null) {
      setMessage(`${nameOf(id)} cannot move that way.`);
      return;
    }
    setPicked({ id, place: next });
    const moved = applyTreeMove(shown, id, next.toIndex, next.depth, maxLevels)?.items ?? shown;
    setMessage(`${describe(id, flattenTree(moved))}.`);
  }

  function onHandleBlur(event: FocusEvent<HTMLButtonElement>, id: string): void {
    if (picked?.id === id && event.relatedTarget !== null) {
      cancel(id);
    }
  }

  function onDragStart({ active }: DragStartEvent): void {
    setDrag({ id: String(active.id), offsetX: 0 });
  }

  function onDragMove({ active, delta }: DragMoveEvent): void {
    // dnd-kit reports moves from an effect, so a last one can arrive after the drop: it changes nothing.
    setDrag((current) =>
      current?.id === String(active.id) ? { id: current.id, offsetX: delta.x } : current,
    );
  }

  function onDragEnd({ active, over, delta }: DragEndEvent): void {
    setDrag(null);
    const id = String(active.id);
    const moving = savedFlat.find((item) => item.id === id);
    if (over === null || moving === undefined) {
      return;
    }
    const toIndex = withoutDescendants(savedFlat, id).findIndex(
      (item) => item.id === String(over.id),
    );
    commit(id, { toIndex, depth: moving.depth + Math.round(delta.x / TREE_INDENT_PX) });
  }

  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${nameOf(String(active.id))}.`,
    onDragOver: ({ active, over }) =>
      over === null
        ? undefined
        : `${nameOf(String(active.id))} is over ${nameOf(String(over.id))}.`,
    onDragEnd: ({ active }) => `${nameOf(String(active.id))} dropped.`,
    onDragCancel: ({ active }) => `Move cancelled. ${nameOf(String(active.id))} was not moved.`,
  };

  /** The level the dragged row is pulled to sideways, shown while dragging. */
  function pulledDepth(item: FlatTreeItem): number {
    const pulled = item.depth + Math.round((drag?.offsetX ?? 0) / TREE_INDENT_PX);
    return Math.max(0, Math.min(pulled, maxLevels - 1));
  }

  return (
    <div className={className}>
      <p id={instructionsId} className="sr-only">
        {TREE_KEY_HELP}
      </p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          setDrag(null);
        }}
        accessibility={{ announcements }}
        // The rows move up when a dragged parent's children hide, so they are measured again all along.
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      >
        <SortableContext
          items={rows.map((item) => item.id)}
          strategy={verticalListSortingStrategy}
          disabled={isLocked}
        >
          <ul aria-label={label} className="flex flex-col gap-1">
            {rows.map((row) => {
              const item = byId.get(row.id);
              if (item === undefined) {
                return null;
              }
              const moves = treeStepMoves(savedFlat, row.id, maxLevels);
              const run = (place: TreePlace | null): (() => void) | null =>
                place === null || isLocked
                  ? null
                  : () => {
                      commit(row.id, place);
                    };
              const controls: SortableTreeItemControls = {
                depth: row.depth,
                moveUp: run(moves.up),
                moveDown: run(moves.down),
                moveInto: run(moves.into),
                moveOut: run(moves.out),
              };
              return (
                <SortableRow
                  key={row.id}
                  id={row.id}
                  itemLabel={getLabel(item)}
                  instructionsId={instructionsId}
                  isPicked={picked?.id === row.id}
                  disabled={disabled}
                  isBusy={isSaving}
                  depth={row.depth}
                  indentPx={TREE_INDENT_PX}
                  pulledDepth={drag?.id === row.id ? pulledDepth(row) : undefined}
                  onKeyDown={(event) => {
                    onHandleKeyDown(event, row.id);
                  }}
                  onBlur={(event) => {
                    onHandleBlur(event, row.id);
                  }}
                >
                  {renderItem(item, controls)}
                </SortableRow>
              );
            })}
          </ul>
        </SortableContext>
      </DndContext>
      <p aria-live="assertive" data-sortable-announcements="" className="sr-only">
        {message}
      </p>
    </div>
  );
}
