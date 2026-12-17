import type { Metadata } from 'next';
import Link from 'next/link';
import type { JSX } from 'react';

import type { PublicGameSummary } from '@zappyo/validation';
import { Button, EmptyState } from '@zappyo/ui';

import { AnalyticsPageMarker } from '@/features/analytics';
import { GameGrid, SectionHeader } from '@/features/catalog';
import { SearchBox } from '@/features/navigation';
import { unindexedPageMetadata } from '@/features/seo';
import { routes } from '@/lib/routes';
import { logServerWarning } from '@/lib/server-log';
import { listGames } from '@/services/games.service';

/** How many popular games the 404 page links to: one row of cards on a wide screen. */
const NOT_FOUND_POPULAR_GAMES = 6;

export function generateMetadata(): Promise<Metadata> {
  return unindexedPageMetadata({
    title: 'Page not found',
    description: 'This page does not exist or has moved. Find a game to play from the home page.',
    path: null,
    follow: true,
  });
}

/**
 * The 404 page for unknown URLs and every `notFound()` (routing-and-rendering.md section 6). It keeps the
 * shell and answers with a real 404 status, and links to popular games so a visitor (and a crawler) who
 * followed an old link still finds a way in (P4-FE-12). Without the games it still answers.
 */
export default async function NotFound(): Promise<JSX.Element> {
  const popularGames = await readPopularGames();
  return (
    <div className="flex flex-col gap-6">
      {/* Counted as a 404, whatever the address looked like (P7-FE-02). */}
      <AnalyticsPageMarker pageType="NOT_FOUND" />
      <EmptyState
        titleLevel={1}
        title="We couldn't find that page"
        description="The link may be old, or the page may have moved. Search for a game or start from the home page."
        action={
          <Button asChild variant="accent" size="lg">
            <Link href={routes.home()}>Go to the home page</Link>
          </Button>
        }
      />
      <div className="flex justify-center">
        <SearchBox label="Find a game" />
      </div>
      {popularGames.length === 0 ? null : (
        <section aria-labelledby="not-found-popular" className="flex flex-col gap-4">
          <SectionHeader
            title="Popular games"
            headingId="not-found-popular"
            link={{ href: routes.popularGames(), label: 'See all' }}
          />
          <GameGrid games={popularGames} />
        </section>
      )}
    </div>
  );
}

async function readPopularGames(): Promise<readonly PublicGameSummary[]> {
  try {
    return (await listGames({ sort: 'popular', pageSize: NOT_FOUND_POPULAR_GAMES })).data;
  } catch (error) {
    logServerWarning('Could not read the popular games for the 404 page', { error: String(error) });
    return [];
  }
}
