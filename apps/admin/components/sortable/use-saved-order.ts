'use client';

import { useCallback, useState } from 'react';

import { toast } from '@/components/feedback/toast-store';

/*
 * The save behind a drag-and-drop list (kyp/adminpanel/ui-ux.md section 9): the new order shows at once,
 * saves automatically with an "Order saved" toast, and snaps back to the saved order with the error if the
 * save fails. One save at a time.
 */

type State<Item> = {
  /** The order of `items` the state belongs to; a different one (the data was loaded again) resets it. */
  key: string;
  /** The order shown while saving and after a save, until the data is loaded again; `null` shows `items`. */
  shown: readonly Item[] | null;
  isSaving: boolean;
};

export type SavedOrder<Item> = {
  /** What to draw. */
  shown: readonly Item[];
  isSaving: boolean;
  /** Shows `next`, runs `persist`, and returns whether it saved. On failure the old order comes back. */
  save: (next: readonly Item[], persist: () => Promise<void>) => Promise<boolean>;
};

/**
 * `keyOf` names an order (for example the ids joined), so a new array with the same order from the parent
 * does not throw away the order being shown.
 */
export function useSavedOrder<Item>(
  items: readonly Item[],
  keyOf: (items: readonly Item[]) => string,
): SavedOrder<Item> {
  const key = keyOf(items);
  const [state, setState] = useState<State<Item>>({ key, shown: null, isSaving: false });
  let current = state;
  if (state.key !== key) {
    current = { key, shown: null, isSaving: state.isSaving };
    setState(current);
  }

  const save = useCallback(
    async (next: readonly Item[], persist: () => Promise<void>): Promise<boolean> => {
      setState((previous) => ({ ...previous, shown: next, isSaving: true }));
      try {
        await persist();
      } catch (error) {
        setState((previous) => ({ ...previous, shown: null, isSaving: false }));
        toast.error(error, 'The new order could not be saved. Please try again.');
        return false;
      }
      setState((previous) => ({ ...previous, isSaving: false }));
      toast.success('Order saved');
      return true;
    },
    [],
  );

  return { shown: current.shown ?? items, isSaving: current.isSaving, save };
}
