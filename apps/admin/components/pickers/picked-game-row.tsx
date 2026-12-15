'use client';

import { X } from 'lucide-react';
import type { JSX } from 'react';

import { IconButton } from '@zappyo/ui';

import { StatusBadge } from '@/components/status-badge';

import type { PickedGame } from './game-picker';

/**
 * One game of a hand-picked list (a collection, a homepage section): its title, its status, a warning when
 * players cannot see it (the website leaves it out), and Remove.
 */
export function PickedGameRow({
  game,
  onRemove,
  disabled = false,
}: {
  game: PickedGame;
  onRemove: () => void;
  disabled?: boolean;
}): JSX.Element {
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
      <span className="min-w-0 flex-1 truncate text-body font-medium">{game.title}</span>
      {game.isVisibleToPlayers ? null : (
        <span className="text-body-sm text-warning">Not visible to players</span>
      )}
      <StatusBadge kind="game" status={game.status} />
      <IconButton
        aria-label={`Remove ${game.title}`}
        className="size-8"
        disabled={disabled}
        onClick={onRemove}
      >
        <X />
      </IconButton>
    </div>
  );
}
