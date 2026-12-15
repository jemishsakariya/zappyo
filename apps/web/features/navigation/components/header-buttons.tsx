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
      className="flex h-10 shrink-0 items-center gap-2 rounded-md bg-surf2 px-3.5 text-body-sm font-semibold text-ink no-underline"
    >
      <Heart aria-hidden className="size-4 fill-current text-acc" />
      <span className="sr-only">Favorites</span>
      <FavoritesCount />
    </Link>
  );
}

/** The solid "Log in" button. Shown only when player registration is on. */
export function LoginButton(): JSX.Element {
  return (
    <Link
      href={routes.login()}
      className="flex h-10 shrink-0 items-center rounded-md bg-ink px-4.5 text-body-sm font-bold text-bg no-underline"
    >
      Log in
    </Link>
  );
}
