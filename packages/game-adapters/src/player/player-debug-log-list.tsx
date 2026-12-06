/**
 * Draws the admin preview's debug log (`usePlayerDebugLog`): one line per entry, oldest first, with the
 * time since the log started and where it came from. Read by screen readers as a list; new lines are not
 * announced, as a game can send many.
 */
import { cn } from '@zappyo/ui';
import type { JSX } from 'react';

import type { DebugLogEntry, DebugLogSource } from './player-debug-log.js';

export interface PlayerDebugLogListProps {
  readonly entries: readonly DebugLogEntry[];
  readonly className?: string | undefined;
}

const SOURCE_LABELS: Readonly<Record<DebugLogSource, string>> = {
  player: 'Player',
  game: 'Game',
  dropped: 'Dropped',
};

export function PlayerDebugLogList({ entries, className }: PlayerDebugLogListProps): JSX.Element {
  if (entries.length === 0) {
    return <p className={cn('text-body-sm text-mute', className)}>Nothing logged yet.</p>;
  }
  return (
    <ol aria-label="Player events" className={cn('font-mono text-body-sm', className)}>
      {entries.map((entry) => (
        <li key={entry.id} data-source={entry.source} className="flex gap-3 py-0.5">
          <span className="w-16 shrink-0 text-right text-mute tabular-nums">
            {(entry.atMs / 1000).toFixed(2)} s
          </span>
          <span
            className={cn(
              'w-16 shrink-0',
              entry.source === 'dropped' ? 'text-danger' : 'text-mute',
            )}
          >
            {SOURCE_LABELS[entry.source]}
          </span>
          <span className="min-w-0 break-words text-ink">{entry.text}</span>
        </li>
      ))}
    </ol>
  );
}
