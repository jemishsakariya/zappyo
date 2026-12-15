import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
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
import { robotsFor } from '@/lib/robots';
import { routes } from '@/lib/routes';
import { listGames } from '@/services/games.service';
import { getTag } from '@/services/tags.service';

type TagPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
};

/** The basic title and description; Phase 4 adds the SEO settings' own. */
export async function generateMetadata({ params }: TagPageProps): Promise<Metadata> {
  const tag = await getTag((await params).slug);
  if (tag === null) {
    return {};
  }
  return {
    title: tagTitle(tag.name),
    description: tagTagline(tag),
    robots: robotsFor({ index: tag.isIndexable, follow: true }),
  };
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
    notFound();
  }
  const query = parseListQuery(await searchParams);
  const games = await listGames({
    tag: slug,
    sort: query.sort,
    page: query.page,
    pageSize: LIST_PAGE_SIZE,
  });

  return (
    <ListPage
      adSlot={<AdSlot placement="category_infeed" />}
      markerFor={favoriteMarkerFor}
      breadcrumb={[{ label: 'Home', href: routes.home() }, { label: `# ${tag.name}` }]}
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
  );
}
