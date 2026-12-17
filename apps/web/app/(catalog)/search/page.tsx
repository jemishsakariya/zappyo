import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import type { JSX } from 'react';

import { AdSlot } from '@/features/ads';
import { SearchPerformed } from '@/features/analytics';
import { ListPage, parsePage, type SearchParams } from '@/features/catalog';
import { SearchBox } from '@/features/navigation';
import { searchResultsCount, SEARCH_HUE } from '@/features/search';
import { favoriteMarkerFor } from '@/features/favorites';
import { unindexedPageMetadata } from '@/features/seo';
import { loadAdsConfig } from '@/lib/ads-config';
import { routes } from '@/lib/routes';
import { cleanSearchText, searchGames } from '@/services/search.service';

type SearchPageProps = { searchParams: Promise<SearchParams> };

/** Never indexed: search results are thin and endless (kyp/frontend/seo.md). */
export async function generateMetadata({ searchParams }: SearchPageProps): Promise<Metadata> {
  const text = cleanSearchText((await searchParams).q);
  return unindexedPageMetadata({
    title: text === null ? 'Search' : `Results for “${text}”`,
    description:
      text === null
        ? 'Search every game on the site by name.'
        : `Free online games matching “${text}”, ready to play in your browser.`,
    path: null,
    follow: true,
  });
}

/**
 * `/search?q=` (P3-FE-09): the games matching the text, best first, 24 a page. The text is trimmed and
 * checked before the API sees it; nothing left to search for goes home. Always dynamic, never cached. The
 * browser counts the search (`search_performed`) when its first page of results is shown.
 */
export default async function SearchPage({ searchParams }: SearchPageProps): Promise<JSX.Element> {
  const params = await searchParams;
  const text = cleanSearchText(params.q);
  if (text === null) {
    redirect(routes.home());
  }
  const currentPage = parsePage(params.page);
  const [results, adsConfig] = await Promise.all([searchGames(text, currentPage), loadAdsConfig()]);

  return (
    <>
      {/* Counted once per search: the first page of results, not each page after it (P7-FE-04). */}
      {currentPage === 1 ? <SearchPerformed query={text} resultCount={results.meta.total} /> : null}
      <ListPage
        adSlot={<AdSlot config={adsConfig} placement="category_infeed" pageType="search" />}
        markerFor={favoriteMarkerFor}
        breadcrumb={[{ label: 'Home', href: routes.home() }, { label: 'Search' }]}
        title={`Results for “${text}”`}
        description={searchResultsCount(results.meta.total)}
        hue={SEARCH_HUE}
        pills={<SearchBox key={text} label="Search again" initialText={text} />}
        games={results.data}
        pagination={{
          currentPage,
          totalPages: results.meta.totalPages,
          hrefForPage: (page) => routes.search(text, { page }),
        }}
        empty={{
          title: 'No games match that search',
          description: 'Check the spelling, or try a shorter or more general word.',
        }}
      />
    </>
  );
}
