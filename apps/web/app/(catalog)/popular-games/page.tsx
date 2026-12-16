import type { Metadata } from 'next';
import type { JSX } from 'react';

import type { SearchParams } from '@/features/catalog';
import { favoriteMarkerFor } from '@/features/favorites';
import { FixedListPage, fixedListMetadata } from '@/features/fixed-lists';

type PageProps = { searchParams: Promise<SearchParams> };

/** Read at request time, so the robots rule follows the running server's settings. */
export function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  return fixedListMetadata('popular', searchParams);
}

/** `/popular-games` (P3-FE-07). */
export default async function PopularGamesPage({ searchParams }: PageProps): Promise<JSX.Element> {
  return (
    <FixedListPage list="popular" searchParams={await searchParams} markerFor={favoriteMarkerFor} />
  );
}
