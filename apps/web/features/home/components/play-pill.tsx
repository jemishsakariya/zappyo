import { Play } from 'lucide-react';
import type { JSX } from 'react';

/**
 * The warm "Play now" pill of the hero (ui-ux-design-system.md 7.2). It is drawn inside the hero's link, so
 * it is not a link or button of its own.
 */
export function PlayPill(): JSX.Element {
  return (
    <span className="inline-flex h-11 items-center gap-2 rounded-pill bg-acc2 px-5.5 text-body-lg font-extrabold text-on-warm">
      <Play aria-hidden="true" className="size-4 fill-current" />
      Play now
    </span>
  );
}
