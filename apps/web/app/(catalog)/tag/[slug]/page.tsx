import type { Metadata } from 'next';
import type { JSX } from 'react';

import {
  LIST_PAGE_SIZE,
  ListPage,
  parseListQuery,
  TAG_HUE,
  tagTagline,
  tagTitle,
  type SearchParams,
} from '@/features/catalog';
import { AdSlot } from '@/features/ads';
import { favoriteMarkerFor } from '@/features/favorites';
import {
  JsonLd,
  pageBreadcrumbJsonLd,
  pageMetadata,
  redirectOrNotFound,
  siteTitle,
  structuredDataContext,
} from '@/features/seo';
import { loadAdsConfig } from '@/lib/ads-config';
import { routes } from '@/lib/routes';
import { listGames } from '@/services/games.service';
import { getTag } from '@/services/tags.service';

type TagPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
};

/**
 * The tag's final SEO values from the API (its index switch and the games minimum included); page 2 and
 * later get the page suffix and their own canonical.
 */
export async function generateMetadata({ params, searchParams }: TagPageProps): Promise<Metadata> {
  const tag = await getTag((await params).slug);
  if (tag === null) {
    return {};
  }
  const { page } = parseListQuery(await searchParams);
  return pageMetadata(({ site }) => ({
    seo: tag.seo,
    fallback: {
      title: siteTitle(tagTitle(tag.name), site.siteName),
      description: tagTagline(tag),
      path: routes.tag(tag.slug),
      isIndexable: tag.isIndexable,
    },
    page,
  }));
}

/**
 * A tag (P3-FE-08): the games with the tag in the chosen order, 24 a page. A hidden or unknown tag, or a
 * page past the last, is a 404.
 */
export default async function TagPage({
  params,
  searchParams,
}: TagPageProps): Promise<JSX.Element> {
  const { slug } = await params;
  const tag = await getTag(slug);
  if (tag === null) {
    return redirectOrNotFound(routes.tag(slug));
  }
  const query = parseListQuery(await searchParams);
  const [games, { origin, nonce }, adsConfig] = await Promise.all([
    listGames({ tag: slug, sort: query.sort, page: query.page, pageSize: LIST_PAGE_SIZE }),
    structuredDataContext(),
    loadAdsConfig(),
  ]);
  const home = { label: 'Home', href: routes.home() };

  return (
    <>
      <JsonLd
        nodes={[
          pageBreadcrumbJsonLd({
            // The structured data names the tag without the "#" the page draws.
            items: [home, { label: tag.name }],
            origin,
            path: routes.tag(tag.slug),
            seo: tag.seo,
            page: query.page,
          }),
        ]}
        nonce={nonce}
      />
      <ListPage
        adSlot={<AdSlot config={adsConfig} placement="category_infeed" pageType="tag" />}
        markerFor={favoriteMarkerFor}
        breadcrumb={[home, { label: `# ${tag.name}` }]}
        title={tagTitle(tag.name)}
        description={tagTagline(tag)}
        hue={TAG_HUE}
        sort={{ current: query.sort, hrefForSort: (sort) => routes.tag(slug, { sort }) }}
        games={games.data}
        pagination={{
          currentPage: query.page,
          totalPages: games.meta.totalPages,
          hrefForPage: (page) => routes.tag(slug, { sort: query.sort, page }),
        }}
        empty={{
          title: 'No games with this tag yet',
          description: 'New games arrive often. Browse the whole catalogue in the meantime.',
        }}
      />
    </>
  );
}
