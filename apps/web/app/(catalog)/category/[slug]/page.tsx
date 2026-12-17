import type { Metadata } from 'next';
import type { JSX } from 'react';

import type { PublicCategory } from '@zappyo/validation';

import { AdSlot } from '@/features/ads';
import { AnalyticsPageMarker } from '@/features/analytics';
import { RichText } from '@/components/rich-text';
import {
  CATEGORY_TAG_PILLS,
  categoryBreadcrumb,
  categoryTagline,
  categoryTitle,
  ContentPanel,
  hasRichText,
  LIST_PAGE_SIZE,
  ListPage,
  parseListQuery,
  TagPills,
  type SearchParams,
} from '@/features/catalog';
import { FaqGroups } from '@/features/faq';
import { favoriteMarkerFor } from '@/features/favorites';
import {
  breadcrumbJsonLd,
  canonicalUrl,
  faqPageJsonLd,
  isStructuredDataOn,
  JsonLd,
  pageMetadata,
  redirectOrNotFound,
  siteTitle,
  structuredDataContext,
} from '@/features/seo';
import { loadAdsConfig } from '@/lib/ads-config';
import { routes } from '@/lib/routes';
import { getCategory } from '@/services/categories.service';
import { listGames } from '@/services/games.service';
import { listTags } from '@/services/tags.service';

type CategoryPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
};

/**
 * The category's final SEO values from the API (its index switch and the games minimum included); page 2
 * and later get the page suffix and their own canonical, and the sort never changes the canonical.
 */
export async function generateMetadata({
  params,
  searchParams,
}: CategoryPageProps): Promise<Metadata> {
  const category = await getCategory((await params).slug);
  if (category === null) {
    return {};
  }
  const { page } = parseListQuery(await searchParams);
  return pageMetadata(({ site }) => ({
    seo: category.seo,
    fallback: {
      title: siteTitle(categoryTitle(category.name), site.siteName),
      description: categoryTagline(category.name),
      path: routes.category(category.slug),
      isIndexable: category.isIndexable,
    },
    page,
  }));
}

/**
 * A category (P3-FE-06): the list template with the category's hue, its tag pills, its games in the chosen
 * order, and the "About + FAQ" panel with the category's description and its FAQ (P4-FE-10).
 * A hidden or unknown category, or a page past the last, is a 404.
 */
export default async function CategoryPage({
  params,
  searchParams,
}: CategoryPageProps): Promise<JSX.Element> {
  const { slug } = await params;
  const category = await getCategory(slug);
  if (category === null) {
    return redirectOrNotFound(routes.category(slug));
  }
  const query = parseListQuery(await searchParams);
  const [games, tags, { origin, nonce }, adsConfig] = await Promise.all([
    listGames({ category: slug, sort: query.sort, page: query.page, pageSize: LIST_PAGE_SIZE }),
    listTags({ category: slug, pageSize: CATEGORY_TAG_PILLS }),
    structuredDataContext(),
    loadAdsConfig(),
  ]);
  const breadcrumb = categoryBreadcrumb(category);
  const pageUrl = canonicalUrl(
    origin,
    routes.category(slug),
    category.seo?.canonicalPath ?? null,
    query.page,
  );

  return (
    <>
      {/* Its page views also send `category_view` (P7-FE-02). */}
      <AnalyticsPageMarker pageType="CATEGORY" categoryId={category.id} />
      <JsonLd
        nodes={[
          faqPageJsonLd(category.faqs, category.seo),
          isStructuredDataOn(category.seo, 'BreadcrumbList')
            ? breadcrumbJsonLd(breadcrumb, origin, pageUrl)
            : null,
        ]}
        nonce={nonce}
      />
      <ListPage
        adSlot={<AdSlot config={adsConfig} placement="category_infeed" pageType="category" />}
        markerFor={favoriteMarkerFor}
        breadcrumb={breadcrumb}
        title={categoryTitle(category.name)}
        description={categoryTagline(category.name)}
        hue={category.colorHue}
        sort={{ current: query.sort, hrefForSort: (sort) => routes.category(slug, { sort }) }}
        pills={<TagPills tags={tags.data} label={`Tags in ${categoryTitle(category.name)}`} />}
        games={games.data}
        pagination={{
          currentPage: query.page,
          totalPages: games.meta.totalPages,
          hrefForPage: (page) => routes.category(slug, { sort: query.sort, page }),
        }}
        empty={{
          title: `No ${category.name.toLowerCase()} games yet`,
          description: 'New games arrive often. Browse the whole catalogue in the meantime.',
        }}
      >
        <AboutPanel category={category} />
      </ListPage>
    </>
  );
}

/**
 * "About {Name} Games" with the category's description beside its FAQ, in the two columns of the
 * `ContentPanel`; either half alone when the other is empty, and nothing when both are.
 */
function AboutPanel({ category }: { category: PublicCategory }): JSX.Element | null {
  const hasAbout = hasRichText(category.descriptionHtml);
  const hasFaq = category.faqs.length > 0;
  if (!hasAbout && !hasFaq) {
    return null;
  }
  return (
    <section aria-label={`About ${categoryTitle(category.name)}`}>
      <ContentPanel>
        {hasAbout ? (
          <div className="flex flex-col gap-3">
            <h2 className="text-title-intro">About {categoryTitle(category.name)}</h2>
            <RichText html={category.descriptionHtml} className="text-body text-mute" />
          </div>
        ) : null}
        {hasFaq ? (
          <div className="flex flex-col gap-3">
            <h2 className="text-title-intro">FAQ</h2>
            <FaqGroups
              groups={category.faqs}
              titleLevel="h3"
              showTitles={category.faqs.length > 1}
            />
          </div>
        ) : null}
      </ContentPanel>
    </section>
  );
}
