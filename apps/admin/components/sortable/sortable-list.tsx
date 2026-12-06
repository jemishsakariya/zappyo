'use client';

import {
  closestCenter,
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  useId,
  useState,
  type FocusEvent,
  type JSX,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import { cn } from '@zappyo/ui';

import { moveInList } from './sortable-order';
import { SortableHandle } from './sortable-handle';
import { useSavedOrder } from './use-saved-order';

/*
 * A list the admin reorders by dragging a row's grip (kyp/adminpanel/ui-ux.md section 9; decision AD-0008):
 * screenshots, homepage sections, collection games, FAQ items. Mouse and touch use dnd-kit; the keyboard
 * is our own (Space picks up, arrows move, Space drops, Escape cancels), with every step announced. The
 * new order saves by itself, and snaps back with the error if the save fails.
 */

/** Move up and Move down for the row's menu; `null` where the row cannot move that way. */
export type SortableItemControls = {
  moveUp: (() => void) | null;
  moveDown: (() => void) | null;
};

export type SortableListProps<Item> = {
  /** Names the list for screen readers, for example "Screenshots". */
  label: string;
  items: readonly Item[];
  getId: (item: Item) => string;
  /** The item's name, used by the grip button and in announcements. */
  getLabel: (item: Item) => string;
  /** The row's content, right of the grip. */
  renderItem: (item: Item, controls: SortableItemControls) => ReactNode;
  /** Saves the new order (every id, in order). A rejected promise snaps the list back. */
  onReorder: (orderedIds: string[]) => Promise<void>;
  /** No grips: the admin may not change the order. */
  disabled?: boolean;
  className?: string;
};

export const LIST_KEY_HELP =
  'To move an item, press Space on its grip, use the up and down arrow keys, then press Space to drop it or Escape to cancel.';

type Picked = { id: string; ids: readonly string[] };

export function SortableList<Item>({
  label,
  items,
  getId,
  getLabel,
  renderItem,
  onReorder,
  disabled = false,
  className,
}: SortableListProps<Item>): JSX.Element {
  const { shown, isSaving, save } = useSavedOrder(items, (list) => list.map(getId).join('\n'));
  const [picked, setPicked] = useState<Picked | null>(null);
  const [message, setMessage] = useState('');
  const instructionsId = useId();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const byId = new Map(shown.map((item) => [getId(item), item]));
  const savedIds = shown.map(getId);
  const ids = picked?.ids ?? savedIds;
  const isLocked = disabled || isSaving;
  const nameOf = (id: string): string => {
    const item = byId.get(id);
    return item === undefined ? id : getLabel(item);
  };
  const where = (id: string, list: readonly string[]): string =>
    `position ${String(list.indexOf(id) + 1)} of ${String(list.length)}`;

  function commit(nextIds: readonly string[], id: string): void {
    if (nextIds.join('\n') === savedIds.join('\n')) {
      setMessage(`${nameOf(id)} dropped. The order did not change.`);
      return;
    }
    const next = nextIds.flatMap((each) => {
      const item = byId.get(each);
      return item === undefined ? [] : [item];
    });
    setMessage(`${nameOf(id)} dropped at ${where(id, nextIds)}.`);
    void save(next, () => onReorder([...nextIds])).then((saved) => {
      if (!saved) {
        setMessage(
          `The order could not be saved. ${nameOf(id)} is back at ${where(id, savedIds)}.`,
        );
      }
    });
  }

  function cancel(id: string): void {
    setPicked(null);
    setMessage(`Move cancelled. ${nameOf(id)} is back at ${where(id, savedIds)}.`);
  }

  function onHandleKeyDown(event: KeyboardEvent<HTMLButtonElement>, id: string): void {
    const { key } = event;
    if (picked === null) {
      if ((key === ' ' || key === 'Enter') && !isLocked) {
        event.preventDefault();
        setPicked({ id, ids: savedIds });
        setMessage(
          `Picked up ${nameOf(id)}, ${where(id, savedIds)}. Use the up and down arrow keys to move it, Space to drop it, Escape to cancel.`,
        );
      }
      return;
    }
    if (picked.id !== id) {
      return;
    }
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      const index = picked.ids.indexOf(id) + (key === 'ArrowUp' ? -1 : 1);
      if (index < 0 || index >= picked.ids.length) {
        setMessage(`${nameOf(id)} is already ${key === 'ArrowUp' ? 'first' : 'last'}.`);
        return;
      }
      const nextIds = moveInList(picked.ids, id, index);
      setPicked({ id, ids: nextIds });
      setMessage(`${nameOf(id)}, ${where(id, nextIds)}.`);
    } else if (key === ' ' || key === 'Enter') {
      event.preventDefault();
      setPicked(null);
      commit(picked.ids, id);
    } else if (key === 'Escape') {
      event.preventDefault();
      cancel(id);
    }
  }

  function onHandleBlur(event: FocusEvent<HTMLButtonElement>, id: string): void {
    // Tabbing away cancels; a blur with nowhere to go is the row moving in the page.
    if (picked?.id === id && event.relatedTarget !== null) {
      cancel(id);
    }
  }

  function onDragEnd({ active, over }: DragEndEvent): void {
    const id = String(active.id);
    if (over === null) {
      return;
    }
    commit(moveInList(savedIds, id, savedIds.indexOf(String(over.id))), id);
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

  return (
    <div className={className}>
      <p id={instructionsId} className="sr-only">
        {LIST_KEY_HELP}
      </p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
        accessibility={{ announcements }}
      >
        <SortableContext
          items={[...ids]}
          strategy={verticalListSortingStrategy}
          disabled={isLocked}
        >
          <ul aria-label={label} className="flex flex-col gap-1">
            {ids.map((id, index) => {
              const item = byId.get(id);
              if (item === undefined) {
                return null;
              }
              const controls: SortableItemControls = {
                moveUp:
                  index === 0 || isLocked
                    ? null
                    : () => {
                        commit(moveInList(savedIds, id, index - 1), id);
                      },
                moveDown:
                  index === ids.length - 1 || isLocked
                    ? null
                    : () => {
                        commit(moveInList(savedIds, id, index + 1), id);
                      },
              };
              return (
                <SortableRow
                  key={id}
                  id={id}
                  itemLabel={getLabel(item)}
                  instructionsId={instructionsId}
                  isPicked={picked?.id === id}
                  disabled={disabled}
                  isBusy={isSaving}
                  onKeyDown={(event) => {
                    onHandleKeyDown(event, id);
                  }}
                  onBlur={(event) => {
                    onHandleBlur(event, id);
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

type SortableRowProps = {
  id: string;
  itemLabel: string;
  instructionsId: string;
  isPicked: boolean;
  /** The admin may not change the order. */
  disabled: boolean;
  /** A save is running. */
  isBusy: boolean;
  /** The row's level in a tree, 0 at the top; each level indents it by `indentPx`. */
  depth?: number;
  indentPx?: number;
  /**
   * While the row is dragged sideways in a tree: the level it would land at. The row is shifted there by
   * its transform, not its margin, because dnd-kit takes a change of the dragged row's layout out of the
   * distance it reports.
   */
  pulledDepth?: number | undefined;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onBlur: (event: FocusEvent<HTMLButtonElement>) => void;
  children: ReactNode;
};

/**
 * One draggable row. While dragged it stays where it would land, outlined, so it is the drop line; while
 * picked with the keyboard it is outlined the same way.
 */
export function SortableRow({
  id,
  itemLabel,
  instructionsId,
  isPicked,
  disabled,
  isBusy,
  depth = 0,
  indentPx = 0,
  pulledDepth,
  onKeyDown,
  onBlur,
  children,
}: SortableRowProps): JSX.Element {
  const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } =
    useSortable({ id, disabled: disabled || isBusy });
  return (
    <li
      ref={setNodeRef}
      data-depth={pulledDepth ?? depth}
      data-dragging={isDragging || isPicked ? 'true' : undefined}
      style={{
        transform: CSS.Translate.toString(
          transform === null || pulledDepth === undefined
            ? transform
            : { ...transform, x: (pulledDepth - depth) * indentPx },
        ),
        transition,
        marginInlineStart: depth * indentPx,
      }}
      className={cn(
        'flex items-center gap-2 rounded-md border border-line bg-surf px-2 py-1.5',
        (isDragging || isPicked) && 'relative z-10 border-acc shadow-md outline-2 outline-acc',
      )}
    >
      <SortableHandle
        itemLabel={itemLabel}
        instructionsId={instructionsId}
        isPicked={isPicked}
        disabled={disabled}
        isBusy={isBusy}
        listeners={listeners}
        handleRef={setActivatorNodeRef}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      />
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}
