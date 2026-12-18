'use client';

import { useMoveToBinWithUndo, type BinnableItem } from '@/hooks/use-move-to-bin-with-undo';

import { useDeletePage, useRestorePage } from '../api/pages.queries';

/** Moves a page to the bin; the toast offers **Undo** (P8-AD-11). A failed move rejects. */
export function useMovePageToBin(): (page: BinnableItem) => Promise<void> {
  const { mutateAsync: moveToBin } = useDeletePage();
  const { mutateAsync: restore } = useRestorePage();
  return useMoveToBinWithUndo({ kind: 'page', moveToBin, restore });
}
