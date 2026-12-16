import type { Metadata } from 'next';
import type { PublicGameSummary, StaticSeoRouteKey } from '@zappyo/validation';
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
import {
  JsonLd,
  pageBreadcrumbJsonLd,
  siteTitle,
  staticRouteMetadata,
  staticRouteSeo,
  structuredDataContext,
} from '@/features/seo';
import { loadAdsConfig } from '@/lib/ads-config';
import { routes } from '@/lib/routes';
import { listGames } from '@/services/games.service';

export type FixedListPageProps = {
  list: FixedListKey;
  searchParams: SearchParams;
  /** The card markers: the page passes the favorite heart. */
  markerFor?: (game: PublicGameSummary) => ReactNode;
};

/** The fixed page whose SEO values each list uses (`GET /v1/seo/settings`). */
const SEO_ROUTE_KEY: Readonly<Record<FixedListKey, StaticSeoRouteKey>> = {
  all: 'games',
  new: 'new-games',
  popular: 'popular-games',
  trending: 'trending-games',
};

/**
 * A fixed list's metadata: the SEO settings' values for the list, else its own title and description;
 * page 2 and later get the page suffix and their own canonical (the sort never does).
 */
export async function fixedListMetadata(
  list: FixedListKey,
  searchParams: Promise<SearchParams>,
): Promise<Metadata> {
  const definition = FIXED_LISTS[list];
  const { page } = parseListQuery(await searchParams);
  return staticRouteMetadata(
    SEO_ROUTE_KEY[list],
    ({ site }) => ({
      title: siteTitle(definition.title, site.siteName),
      description: definition.description,
      path: definition.href({}),
    }),
    page,
  );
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
  const [games, seo, { origin, nonce }, adsConfig] = await Promise.all([
    listGames({ sort: definition.sort ?? query.sort, page: query.page, pageSize: LIST_PAGE_SIZE }),
    staticRouteSeo(SEO_ROUTE_KEY[list]),
    structuredDataContext(),
    loadAdsConfig(),
  ]);
  const hasSortSwitch = definition.sort === null;
  const breadcrumb = [{ label: 'Home', href: routes.home() }, { label: definition.title }];

  return (
    <>
      <JsonLd
        nodes={[
          pageBreadcrumbJsonLd({
            items: breadcrumb,
            origin,
            path: definition.href({}),
            seo,
            page: query.page,
          }),
        ]}
        nonce={nonce}
      />
      <ListPage
        adSlot={<AdSlot config={adsConfig} placement="category_infeed" pageType="games_list" />}
        breadcrumb={breadcrumb}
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
    </>
  );
}
