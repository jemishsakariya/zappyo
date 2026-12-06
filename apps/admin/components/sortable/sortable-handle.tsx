'use client';

import type { DraggableSyntheticListeners } from '@dnd-kit/core';
import { GripVertical } from 'lucide-react';
import type { FocusEvent, JSX, KeyboardEvent } from 'react';

import { cn } from '@zappyo/ui';

type SortableHandleProps = {
  /** The item's name: the button reads "Move Car Racing". */
  itemLabel: string;
  /** The id of the hidden text that explains the keys. */
  instructionsId: string;
  /** Picked up with the keyboard and being moved. */
  isPicked: boolean;
  /** The admin may not change the order. */
  disabled: boolean;
  /** A save is running: the grip keeps its focus but does nothing until it ends. */
  isBusy: boolean;
  /** The mouse and touch listeners from dnd-kit (dragging starts from the handle only). */
  listeners: DraggableSyntheticListeners;
  handleRef: (element: HTMLButtonElement | null) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onBlur: (event: FocusEvent<HTMLButtonElement>) => void;
};

/** The grip on the left of a draggable row (kyp/adminpanel/ui-ux.md section 9). */
export function SortableHandle({
  itemLabel,
  instructionsId,
  isPicked,
  disabled,
  isBusy,
  listeners,
  handleRef,
  onKeyDown,
  onBlur,
}: SortableHandleProps): JSX.Element {
  return (
    <button
      ref={handleRef}
      type="button"
      aria-label={`Move ${itemLabel}`}
      aria-describedby={instructionsId}
      aria-pressed={isPicked}
      disabled={disabled}
      aria-disabled={isBusy || undefined}
      className={cn(
        'inline-flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-sm text-mute hover:bg-surf2 disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-wait aria-disabled:opacity-50',
        isPicked && 'bg-acc-fill text-acc',
      )}
      {...listeners}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      <GripVertical aria-hidden="true" className="size-4" />
    </button>
  );
}
