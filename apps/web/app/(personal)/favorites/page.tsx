import type { Metadata } from 'next';
import Link from 'next/link';
import type { JSX } from 'react';

import { Breadcrumb } from '@zappyo/ui';

import { ListBanner } from '@/features/catalog';
import {
  FAVORITES_HUE,
  FAVORITES_TAGLINE,
  FAVORITES_TITLE,
  FavoritesList,
} from '@/features/favorites';
import { robotsFor } from '@/lib/robots';
import { routes } from '@/lib/routes';

/**
 * Never indexed: the list is the visitor's own (FE-0005). A function, so the configuration is read for each
 * request and not when the module loads: `next build` runs without the environment.
 */
export function generateMetadata(): Metadata {
  return { title: FAVORITES_TITLE, robots: robotsFor({ index: false, follow: true }) };
}

/**
 * `/favorites` (P3-FE-10): the banner is in the server HTML; the games come from the device list, so they
 * are drawn in the browser.
 */
export default function FavoritesPage(): JSX.Element {
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumb
        items={[{ label: 'Home', href: routes.home() }, { label: FAVORITES_TITLE }]}
        linkComponent={Link}
      />
      <ListBanner title={FAVORITES_TITLE} description={FAVORITES_TAGLINE} hue={FAVORITES_HUE} />
      <FavoritesList />
    </div>
  );
}
