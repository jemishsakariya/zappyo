import type { JSX } from 'react';

import { cn } from '@zappyo/ui';

import { sizeLabel, type AdPlacement } from '../lib/placements';

export type AdSlotBoxProps = {
  placement: AdPlacement;
};

/**
 * One ad placement as the prototype draws it in development: "ADVERTISEMENT" 6px above a box of the
 * placement's reserved size, dashed and striped, with the placement's name and size
 * (kyp/frontend/ui-ux-design-system.md, `AdSlot`). The size is set by CSS for phones and larger screens,
 * so it is right in the server HTML and nothing moves when the page loads.
 */
export function AdSlotBox({ placement }: AdSlotBoxProps): JSX.Element {
  return (
    <div
      data-ad-placement={placement.name}
      className={cn('flex flex-col gap-1.5', placement.isCentred && 'items-center')}
    >
      <span className="label-mono-xs text-mute">Advertisement</span>
      <div
        data-testid="ad-box"
        className={cn(
          'ad-placeholder flex w-full items-center justify-center text-center font-mono text-meta-sm text-mute',
          placement.isCentred ? 'rounded-sm' : 'rounded-md',
          placement.boxClassName,
        )}
      >
        <span className="tablet:hidden">
          {placement.name} · {sizeLabel(placement.phone)}
        </span>
        <span className="hidden tablet:inline">
          {placement.name} · {sizeLabel(placement.desktop)}
        </span>
      </div>
    </div>
  );
}
