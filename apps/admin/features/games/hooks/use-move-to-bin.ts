'use client';

import { useCallback } from 'react';

import { toast } from '@/components/feedback/toast-store';

import { useMoveGameToBin, useRestoreGame } from '../api/games.queries';
import { BIN_TOASTS, RESTORE_FAILED } from '../lib/game-bin';

/**
 * Moves a game to the bin and says so in a toast with **Undo**, which brings it back. Undo may be pressed
 * after the screen that moved the game is gone (the editor sends the admin to the list), so it reports its
 * own result in a toast too. A failed move rejects, for the confirm dialog to show.
 */
export function useMoveToBin(): (game: { id: string; title: string }) => Promise<void> {
  const move = useMoveGameToBin();
  const restore = useRestoreGame();
  const { mutateAsync: moveAsync } = move;
  const { mutateAsync: restoreAsync } = restore;

  return useCallback(
    async (game) => {
      await moveAsync(game.id);
      toast.success(BIN_TOASTS.moved(game.title), {
        action: {
          label: 'Undo',
          onAction: () => {
            void restoreAsync(game.id).then(
              () => toast.success(BIN_TOASTS.restored(game.title)),
              (error: unknown) => toast.error(error, RESTORE_FAILED),
            );
          },
        },
      });
    },
    [moveAsync, restoreAsync],
  );
}
