import type { Metadata } from 'next';
import type { JSX } from 'react';

import { robotsFor } from '@/lib/robots';
import { routes } from '@/lib/routes';
import { listGames } from '@/services/games.service';

import { FIXED_LISTS, type FixedListKey } from '../lib/fixed-lists';
import { LIST_PAGE_SIZE } from '../lib/list-page-size';
import { parseListQuery, type SearchParams } from '../lib/list-query';

import { ListPage } from './list-page';

export type FixedListPageProps = {
  list: FixedListKey;
  searchParams: SearchParams;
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
