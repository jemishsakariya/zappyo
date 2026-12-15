'use client';

import type { PublicScreenshot } from '@zappyo/validation';
import Image from 'next/image';
import type { JSX } from 'react';

import { mediaImageLoader } from '@/features/catalog';

export type GameScreenshotsProps = {
  screenshots: readonly PublicScreenshot[];
};

/**
 * The game's screenshots in the admins' order, each at its own shape (1,280 × 720 either way). The loader
 * picks the media variant for each width (decision FE-0023), so this is a client component.
 */
export function GameScreenshots({ screenshots }: GameScreenshotsProps): JSX.Element {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-3">
      {screenshots.map((screenshot) => (
        <li key={screenshot.url}>
          <Image
            src={screenshot.url}
            alt={screenshot.altText}
            width={screenshot.width}
            height={screenshot.height}
            sizes="(max-width: 640px) 100vw, 320px"
            loader={mediaImageLoader}
            className="h-auto w-full rounded-lg bg-surf2"
          />
        </li>
      ))}
    </ul>
  );
}
