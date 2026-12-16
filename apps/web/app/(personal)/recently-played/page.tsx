import type { Metadata } from 'next';
import Link from 'next/link';
import type { JSX } from 'react';

import { Breadcrumb } from '@zappyo/ui';

import { ListBanner } from '@/features/catalog';
import {
  RECENTLY_PLAYED_HUE,
  RECENTLY_PLAYED_TAGLINE,
  RECENTLY_PLAYED_TITLE,
  RecentlyPlayedList,
} from '@/features/recently-played';
import { unindexedPageMetadata } from '@/features/seo';
import { routes } from '@/lib/routes';

/**
 * Never indexed: the list is the visitor's own (FE-0005). A function, so the configuration is read for each
 * request and not when the module loads: `next build` runs without the environment.
 */
export function generateMetadata(): Promise<Metadata> {
  return unindexedPageMetadata({
    title: RECENTLY_PLAYED_TITLE,
    description: 'The games you played lately, newest first, kept in this browser or your account.',
    path: routes.recentlyPlayed(),
    follow: true,
  });
}

/**
 * `/recently-played` (P3-FE-11): the banner is in the server HTML; the games come from the device list, so
 * they are drawn in the browser.
 */
export default function RecentlyPlayedPage(): JSX.Element {
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumb
        items={[{ label: 'Home', href: routes.home() }, { label: RECENTLY_PLAYED_TITLE }]}
        linkComponent={Link}
      />
      <ListBanner
        title={RECENTLY_PLAYED_TITLE}
        description={RECENTLY_PLAYED_TAGLINE}
        hue={RECENTLY_PLAYED_HUE}
      />
      <RecentlyPlayedList />
    </div>
  );
}
