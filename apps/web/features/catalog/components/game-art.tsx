'use client';

import type { PublicGameSummary } from '@zappyo/validation';
import { cn, hueStyle } from '@zappyo/ui';
import Image from 'next/image';
import type { JSX } from 'react';

import { mediaImageLoader } from '../lib/media-image-loader';

export type GameArtProps = {
  game: Pick<PublicGameSummary, 'title' | 'thumbnailUrl' | 'primaryCategory'>;
  /** The `sizes` of the image: how wide it is drawn (kyp/frontend/performance.md section 3). */
  sizes: string;
  /** Only for the image that is the page's largest paint. */
  priority?: boolean;
  /** The radius and shape of the box: the image takes the radius of its component. */
  className?: string;
};

/**
 * The artwork of a tile or card. The box is filled with the category swatch (or `bg-surf2` for a game with
 * no category colour), so it has its colour and size before the image arrives and when there is no image.
 * The loader picks the media variant for each width (decision FE-0023), so this is a client component:
 * `next/image` takes the loader function only there. The image's text is empty because the link around it
 * already says the game's title; repeating it would make screen readers read it twice.
 */
export function GameArt({ game, sizes, priority = false, className }: GameArtProps): JSX.Element {
  const hue = game.primaryCategory?.colorHue ?? null;
  return (
    <div
      className={cn('relative overflow-hidden', hue === null ? 'bg-surf2' : 'bg-swatch', className)}
      style={hue === null ? undefined : hueStyle(hue)}
    >
      {game.thumbnailUrl === null ? null : (
        <Image
          src={game.thumbnailUrl}
          alt=""
          fill
          sizes={sizes}
          // The page's largest paint loads at once and first (`priority` is deprecated in Next.js 16).
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          loader={mediaImageLoader}
          className="object-cover"
        />
      )}
    </div>
  );
}
