import { systemPlacementOf } from '@zappyo/validation';
import type { JSX } from 'react';

import { cn } from '@zappyo/ui';

/*
 * A small drawing of a website page with the placement's place marked (P5-AD-03). Plain boxes, no ad: the
 * admin panel never shows a real ad (kyp/adminpanel/security.md section 4).
 */

/** Where each of the website's placements sits; an admin's own placements sit between homepage sections. */
type Spot = 'between-sections' | 'under-grid' | 'under-player' | 'sidebar' | 'under-text';

const SPOTS: Readonly<Record<string, Spot>> = {
  home_leaderboard: 'between-sections',
  category_infeed: 'under-grid',
  game_below_player: 'under-player',
  game_sidebar: 'sidebar',
  blog_list_infeed: 'under-grid',
  blog_post_bottom: 'under-text',
};

const BLOCK = 'rounded-sm bg-surf2';
const SLOT = 'rounded-sm border-2 border-dashed border-acc bg-acc/15';

function Slot({ className }: { className?: string }): JSX.Element {
  return <div data-testid="placement-slot" className={cn(SLOT, className)} />;
}

function Main({ spot }: { spot: Spot }): JSX.Element {
  switch (spot) {
    case 'under-player':
      return (
        <div className="flex flex-1 flex-col gap-1.5">
          <div className={cn(BLOCK, 'h-14')} />
          <Slot className="h-4" />
          <div className={cn(BLOCK, 'h-6')} />
        </div>
      );
    case 'sidebar':
      return (
        <div className="flex flex-1 gap-1.5">
          <div className="flex flex-2 flex-col gap-1.5">
            <div className={cn(BLOCK, 'h-14')} />
            <div className={cn(BLOCK, 'h-10')} />
          </div>
          <div className="flex flex-1 flex-col gap-1.5">
            <Slot className="h-10" />
            <div className={cn(BLOCK, 'h-14')} />
          </div>
        </div>
      );
    case 'under-grid':
      return (
        <div className="flex flex-1 flex-col gap-1.5">
          <div className="grid grid-cols-4 gap-1">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className={cn(BLOCK, 'h-5')} />
            ))}
          </div>
          <Slot className="h-4" />
        </div>
      );
    case 'under-text':
      return (
        <div className="flex flex-1 flex-col gap-1.5">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className={cn(BLOCK, 'h-2.5')} />
          ))}
          <Slot className="h-4" />
        </div>
      );
    case 'between-sections':
      return (
        <div className="flex flex-1 flex-col gap-1.5">
          <div className={cn(BLOCK, 'h-10')} />
          <Slot className="h-4" />
          <div className={cn(BLOCK, 'h-10')} />
        </div>
      );
  }
}

/** The page with the placement marked, named for screen readers by where it is. */
export function PlacementDiagram({
  placementKey,
  description,
}: {
  placementKey: string;
  /** Where it sits, in words: the placement's description, or the custom placements' rule. */
  description: string;
}): JSX.Element {
  const spot = SPOTS[placementKey] ?? 'between-sections';
  const where =
    systemPlacementOf(placementKey) === null
      ? 'Between homepage sections, where an ad section of the homepage names it.'
      : description;
  return (
    <figure className="flex flex-col gap-2">
      <div
        role="img"
        aria-label={`Where it shows: ${where}`}
        className="flex w-56 flex-col gap-1.5 rounded-md border border-line bg-bg p-2"
      >
        <div className={cn(BLOCK, 'h-3')} />
        <Main spot={spot} />
      </div>
      <figcaption className="text-meta text-mute">{where}</figcaption>
    </figure>
  );
}
