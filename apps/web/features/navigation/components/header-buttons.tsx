import { Heart } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import { FavoritesCount } from '@/features/favorites';
import { routes } from '@/lib/routes';

/**
 * The favorites link with the number of favorites. The count is kept on the device (FE-0005), so the
 * server cannot know it: `FavoritesCount` reserves its space so the header does not move when it fills in.
 */
export function FavoritesButton(): JSX.Element {
  return (
    <Link
      href={routes.favorites()}
      className="relative flex h-10 shrink-0 touch-target items-center gap-2 rounded-md bg-surf2 px-3.5 text-body-sm font-semibold text-ink no-underline max-tablet:w-10 max-tablet:justify-center max-tablet:px-0"
    >
      <Heart aria-hidden className="size-4 fill-current text-acc" />
      <span className="sr-only">Favorites</span>
      {/* On a phone the count is a badge on the heart, so the header fits at 360px (P3-FE-17). */}
      <FavoritesCount className="max-tablet:absolute max-tablet:-top-1.5 max-tablet:-right-1.5 max-tablet:h-5 max-tablet:min-w-5 max-tablet:rounded-pill max-tablet:bg-acc-fill max-tablet:px-1 max-tablet:text-center max-tablet:text-[11px] max-tablet:leading-5 max-tablet:text-white max-tablet:empty:hidden" />
    </Link>
  );
}
