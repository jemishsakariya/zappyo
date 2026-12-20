'use client';

import { useCallback } from 'react';

import { toast } from '@/components/feedback/toast-store';
import {
  CONTENT_BIN_TOASTS,
  restoreFailedMessage,
  type BinnedContentKind,
} from '@/lib/content-bin';

/** A page or a post, as the bin's words name it. */
export type BinnableItem = { id: string; title: string };

/**
 * Moves a page or post to the bin and says so in a toast with **Undo**, which brings it back as a draft
 * (P8-AD-11, as `useMoveToBin` does for games). Undo may be pressed after the screen that moved the item is
 * gone (the editor sends the admin to the list), so it reports its own result in a toast too: a slug taken
 * meanwhile shows the API's words. A failed move rejects, for the confirm dialog to show.
 */
export function useMoveToBinWithUndo({
  kind,
  moveToBin,
  restore,
}: {
  kind: BinnedContentKind;
  moveToBin: (id: string) => Promise<unknown>;
  restore: (id: string) => Promise<unknown>;
}): (item: BinnableItem) => Promise<void> {
  return useCallback(
    async (item) => {
      await moveToBin(item.id);
      toast.success(CONTENT_BIN_TOASTS.moved(item.title), {
        action: {
          label: 'Undo',
          onAction: () => {
            void restore(item.id).then(
              () => toast.success(CONTENT_BIN_TOASTS.restored(item.title)),
              (error: unknown) => toast.error(error, restoreFailedMessage(kind)),
            );
          },
        },
      });
    },
    [kind, moveToBin, restore],
  );
}
