import { IconButton } from '@zappyo/ui';
import { Heart } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import { routes } from '@/lib/routes';

/**
 * The favorites link: only the heart, the same 40×40 shape as the theme button beside it. It shows no
 * number (the owner's choice, 2026-12-27): with no favorites the number's space looked empty.
 */
export function FavoritesButton(): JSX.Element {
  return (
    <IconButton asChild aria-label="Favorites" className="text-acc">
      <Link href={routes.favorites()}>
        <Heart aria-hidden className="fill-current" />
      </Link>
    </IconButton>
  );
}
