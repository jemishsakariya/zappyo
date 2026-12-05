import type { JSX } from 'react';

import { cn } from '../lib/cn.js';

export type KeyCapProps = {
  /** The key or keys, for example "Arrow keys" or "Space". */
  keys: string;
  /** What the key does, for example "Move". */
  action: string;
  className?: string;
};

/** One row of a game's controls: a key cap and what it does. */
export function KeyCap({ keys, action, className }: KeyCapProps): JSX.Element {
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <kbd className="inline-block min-w-24 rounded-[7px] border-b-2 border-line bg-surf2 px-2 py-1.25 text-center font-mono text-meta-sm text-ink">
        {keys}
      </kbd>
      <span className="text-body-sm text-mute">{action}</span>
    </div>
  );
}
