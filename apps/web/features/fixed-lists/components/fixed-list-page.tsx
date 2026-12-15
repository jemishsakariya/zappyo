import type { Metadata } from 'next';
import type { PublicGameSummary } from '@zappyo/validation';
import type { JSX, ReactNode } from 'react';

import {
  FIXED_LISTS,
  LIST_PAGE_SIZE,
  ListPage,
  parseListQuery,
  type FixedListKey,
  type SearchParams,
} from '@/features/catalog';
import { AdSlot } from '@/features/ads';
import { robotsFor } from '@/lib/robots';
import { routes } from '@/lib/routes';
import { listGames } from '@/services/games.service';

export type FixedListPageProps = {
  list: FixedListKey;
  searchParams: SearchParams;
  /** The card markers: the page passes the favorite heart. */
  markerFor?: (game: PublicGameSummary) => ReactNode;
};

/** A fixed list's title and description; Phase 4 adds the SEO settings' own. */
export function fixedListMetadata(list: FixedListKey): Metadata {
  const definition = FIXED_LISTS[list];
  return {
    title: definition.title,
    description: definition.description,
    robots: robotsFor({ index: true, follow: true }),
  };
}

/**
 * `/games`, `/new-games`, `/popular-games` and `/trending-games` (P3-FE-07): published games in the list's
 * order, 24 a page, under the list's fixed banner. Only `/games` has the sort switch.
 */
export async function FixedListPage({
  list,
  searchParams,
  markerFor,
}: FixedListPageProps): Promise<JSX.Element> {
  const definition = FIXED_LISTS[list];
  const query = parseListQuery(searchParams);
  const games = await listGames({
    sort: definition.sort ?? query.sort,
    page: query.page,
    pageSize: LIST_PAGE_SIZE,
  });
  const hasSortSwitch = definition.sort === null;

  return (
    <ListPage
      adSlot={<AdSlot placement="category_infeed" />}
      breadcrumb={[{ label: 'Home', href: routes.home() }, { label: definition.title }]}
      title={definition.title}
      description={definition.description}
      hue={definition.hue}
      sort={
        hasSortSwitch
          ? { current: query.sort, hrefForSort: (sort) => definition.href({ sort }) }
          : undefined
      }
      games={games.data}
      {...(markerFor === undefined ? {} : { markerFor })}
      pagination={{
        currentPage: query.page,
        totalPages: games.meta.totalPages,
        hrefForPage: (page) =>
          definition.href(hasSortSwitch ? { sort: query.sort, page } : { page }),
      }}
      empty={{
        title: 'No games yet',
        description: 'New games arrive often. Come back soon.',
      }}
    />
  );
}
