import { Heart } from 'lucide-react';
import type { JSX } from 'react';

/**
 * The 26px round heart on the card of a favourite game (ui-ux-design-system.md 7.2, `GameCard`). It is a
 * mark, not a button: the heart that changes a favourite is on the game page.
 */
export function HeartMarker(): JSX.Element {
  return (
    <span
      role="img"
      aria-label="In your favorites"
      className="grid size-6.5 place-items-center rounded-pill bg-surf text-acc"
    >
      <Heart aria-hidden="true" className="size-3.5 fill-current" />
    </span>
  );
}
