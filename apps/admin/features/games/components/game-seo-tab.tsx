'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { JSX } from 'react';

import { SeoFieldsCard } from '@/features/seo';

import { gameKeys } from '../api/games.queries';

import { useGameEditor } from './game-editor-shell';

/**
 * `/games/[gameId]/seo` (P4-AD-02): the game's SEO fields card, saved with `games.edit` or `seo.manage`
 * (the shell decides `canEdit` per tab). The social image is set here; after a save the game is read again,
 * so the Media tab sends the new one back when it saves.
 */
export function GameSeoTab(): JSX.Element {
  const { game, canEdit } = useGameEditor();
  const queryClient = useQueryClient();
  return (
    <SeoFieldsCard
      target="game"
      entityId={game.id}
      readOnly={!canEdit}
      isOnWebsite={game.status === 'PUBLISHED' && !game.isDisabled}
      onSaved={() => {
        void queryClient.invalidateQueries({ queryKey: gameKeys.detail(game.id) });
      }}
    />
  );
}
