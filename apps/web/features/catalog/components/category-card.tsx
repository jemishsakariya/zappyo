import type { PublicCategoryListItem } from '@zappyo/validation';
import { cn, hueStyle } from '@zappyo/ui';
import Link from 'next/link';
import type { JSX } from 'react';

import { routes } from '@/lib/routes';

import { LIFT_ON_HOVER } from './game-tile';

export type CategoryCardProps = {
  category: Pick<PublicCategoryListItem, 'slug' | 'name' | 'colorHue' | 'gamesCount'>;
};

/** "1 game", "24 games". */
export function gamesCountLabel(count: number): string {
  return count === 1 ? '1 game' : `${String(count)} games`;
}

/**
 * A card in "Popular categories" (ui-ux-design-system.md 7.2): the category tint with a tilted swatch
 * shape in the corner, the name and its number of games. The card is one link to the category page.
 */
export function CategoryCard({ category }: CategoryCardProps): JSX.Element {
  const hue = category.colorHue;
  return (
    <Link
      href={routes.category(category.slug)}
      style={hue === null ? undefined : hueStyle(hue)}
      className={cn(
        'relative flex h-24 flex-col justify-center gap-1 overflow-hidden rounded-xl p-4 text-ink no-underline',
        hue === null ? 'bg-surf2' : 'bg-tint',
        LIFT_ON_HOVER,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute -right-3.5 -bottom-3.5 size-18 rotate-14 rounded-[20px]',
          hue === null ? 'bg-line' : 'bg-swatch',
        )}
      />
      <span className="relative truncate pr-14 text-title-card">{category.name}</span>
      <span className="relative label-mono normal-case text-mute">
        {gamesCountLabel(category.gamesCount)}
      </span>
    </Link>
  );
}
