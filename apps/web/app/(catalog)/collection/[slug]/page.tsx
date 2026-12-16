import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdSlot } from '@/features/ads';
import { RichText } from '@/components/rich-text';
import {
  COLLECTION_HUE,
  collectionTagline,
  ContentPanel,
  hasRichText,
  ListPage,
  parsePage,
  type SearchParams,
} from '@/features/catalog';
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
import { getCollectionPage } from '@/services/collections.service';

type CollectionPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
};

/**
 * The collection's final SEO values from the API; page 2 and later get the page suffix and their own
 * canonical.
 */
export async function generateMetadata({
  params,
  searchParams,
}: CollectionPageProps): Promise<Metadata> {
  const answer = await getCollectionPage((await params).slug);
  if (answer === null) {
    return {};
  }
  const collection = answer.data;
  const page = parsePage((await searchParams).page);
  return pageMetadata(({ site }) => ({
    seo: collection.seo,
    fallback: {
      title: siteTitle(collection.title, site.siteName),
      description: collectionTagline(collection.gamesCount),
      path: routes.collection(collection.slug),
      isIndexable: collection.isIndexable,
    },
    page,
  }));
}

/**
 * A collection (P3-FE-08): its games in the admins' order, without a sort switch, and its description
 * below when it has one. A draft or unknown collection, or a page past the last, is a 404.
 */
export default async function CollectionPage({
  params,
  searchParams,
}: CollectionPageProps): Promise<JSX.Element> {
  const { slug } = await params;
  const currentPage = parsePage((await searchParams).page);
  const [answer, { origin, nonce }, adsConfig] = await Promise.all([
    getCollectionPage(slug, currentPage),
    structuredDataContext(),
    loadAdsConfig(),
  ]);
  if (answer === null) {
    return redirectOrNotFound(routes.collection(slug));
  }
  const collection = answer.data;
  const breadcrumb = [{ label: 'Home', href: routes.home() }, { label: collection.title }];

  return (
    <>
      <JsonLd
        nodes={[
          pageBreadcrumbJsonLd({
            items: breadcrumb,
            origin,
            path: routes.collection(collection.slug),
            seo: collection.seo,
            page: currentPage,
          }),
        ]}
        nonce={nonce}
      />
      <ListPage
        adSlot={<AdSlot config={adsConfig} placement="category_infeed" pageType="collection" />}
        markerFor={favoriteMarkerFor}
        breadcrumb={breadcrumb}
        title={collection.title}
        description={collectionTagline(collection.gamesCount)}
        hue={COLLECTION_HUE}
        games={collection.games}
        pagination={{
          currentPage,
          totalPages: answer.meta.totalPages,
          hrefForPage: (page) => routes.collection(slug, { page }),
        }}
        empty={{
          title: 'This collection is empty for now',
          description: 'Its games will be back soon. Browse the whole catalogue in the meantime.',
        }}
      >
        {hasRichText(collection.descriptionHtml) ? (
          <section aria-labelledby="collection-about">
            <ContentPanel>
              <div className="flex flex-col gap-3">
                <h2 id="collection-about" className="text-title-intro">
                  About this collection
                </h2>
                <RichText html={collection.descriptionHtml} className="text-body text-mute" />
              </div>
            </ContentPanel>
          </section>
        ) : null}
      </ListPage>
    </>
  );
}
