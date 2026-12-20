import type { Metadata } from 'next';
import Link from 'next/link';
import type { JSX } from 'react';

import { Breadcrumb, type BreadcrumbItem } from '@zappyo/ui';

import { AdSlot } from '@/features/ads';
import { AnalyticsPageMarker } from '@/features/analytics';
import {
  CrossOriginIsolatedPage,
  GameActions,
  GameInfoPanel,
  POPULAR_STRIP_SIZE,
  PopularStrip,
  RelatedPanel,
  toPlayableGame,
} from '@/features/game';
import { ReportGameProvider, ReportProblemButton, reportedGameOf } from '@/features/game-report';
import { GamePagePlayer } from '@/features/player';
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
  videoGameJsonLd,
} from '@/features/seo';
import { loadAdsConfig } from '@/lib/ads-config';
import { getConfig } from '@/lib/config';
import { loadFeatureFlags } from '@/lib/feature-flags';
import { isIsolatedPageRequest } from '@/lib/request-page-isolation';
import { logServerWarning } from '@/lib/server-log';
import { routes } from '@/lib/routes';
import { getGame, listGames, listRelatedGames } from '@/services/games.service';

type GamePageProps = {
  params: Promise<{ slug: string }>;
};

/** The number of "More like this" games (prototype-reference.md section 4). */
const RELATED_GAMES = 6;

/**
 * The games around the game, which the page can do without: a list that cannot be read is logged and left
 * out, and the game itself still shows.
 */
async function orNone<T>(read: Promise<T>, none: T, what: string): Promise<T> {
  try {
    return await read;
  } catch (error) {
    logServerWarning(`Game page: ${what} left out`, { error: String(error) });
    return none;
  }
}

/**
 * The game's final SEO values from the API (its own fields, else its text, else the site defaults); an old
 * cached answer without them falls back to the title, short description and thumbnail.
 */
export async function generateMetadata({ params }: GamePageProps): Promise<Metadata> {
  const game = await getGame((await params).slug);
  if (game === null) {
    return {};
  }
  return pageMetadata(({ site }) => ({
    seo: game.seo,
    fallback: {
      title: siteTitle(game.title, site.siteName),
      description: game.shortDescription,
      path: routes.game(game.slug),
      imageUrl: game.artworkUrl ?? game.iconUrl,
    },
  }));
}

/**
 * The game page (P3-FE-12, prototype-reference.md section 4): the breadcrumb; the player and everything
 * about the game on the left; "More like this" on the right; "Popular right now" below both. The two
 * columns wrap to one when there is no room. The two ad slots and the player's ad breaks follow the game's
 * own ads switch and age rule (P5-FE-04, P5-FE-06). "Report a problem" opens the report dialog (P6-FE-08).
 * Drafts, hidden games and unknown slugs answer 404.
 *
 * The page of a game with cross-origin isolation on is itself isolated (`proxy.ts`, FE-0035): nothing from
 * another site may load there, so it has no ad slots and no ad breaks, and it stays in a document of its
 * own (`CrossOriginIsolatedPage`).
 */
export default async function GamePage({ params }: GamePageProps): Promise<JSX.Element> {
  const { slug } = await params;
  const [game, related, popular, { origin, nonce }, adsConfig, features, isolated] =
    await Promise.all([
      getGame(slug),
      orNone(listRelatedGames(slug, RELATED_GAMES), [], 'related games'),
      orNone(
        listGames({ sort: 'trending', pageSize: POPULAR_STRIP_SIZE + 1 }).then((page) => page.data),
        [],
        'popular games',
      ),
      structuredDataContext(),
      loadAdsConfig(),
      loadFeatureFlags(),
      isIsolatedPageRequest(),
    ]);
  if (game === null) {
    return redirectOrNotFound(routes.game(slug));
  }
  const config = getConfig();
  const adGame = { isAdsEnabled: game.isAdsEnabled, ageClassification: game.ageClassification };
  const breadcrumb: BreadcrumbItem[] = [
    { label: 'Home', href: routes.home() },
    ...(game.primaryCategory === null
      ? []
      : [{ label: game.primaryCategory.name, href: routes.category(game.primaryCategory.slug) }]),
    { label: game.title },
  ];
  const pageUrl = canonicalUrl(origin, routes.game(game.slug), game.seo?.canonicalPath ?? null);
  const playerColumn = (reportAction: JSX.Element | null): JSX.Element => (
    <div className="flex min-w-0 flex-[999_1_600px] flex-col gap-6">
      <GamePagePlayer
        key={game.play.gameKey}
        slug={game.slug}
        gameId={game.id}
        game={toPlayableGame(game)}
        hosting={{
          gameDomain: config.gameDomain,
          protocol: config.gameDomainProtocol,
          siteOrigin: config.webOrigin,
        }}
        developer={game.developerName}
        actions={
          <GameActions
            slug={game.slug}
            gameId={game.id}
            title={game.title}
            showRatings={features.ratings}
            showFavorite={features.favorites}
          />
        }
        {...(isolated
          ? {}
          : {
              ads: {
                config: adsConfig,
                game: { slug: game.slug, capabilities: game.play.capabilities, ...adGame },
              },
            })}
      />
      {isolated ? null : (
        <AdSlot config={adsConfig} placement="game_below_player" pageType="game" game={adGame} />
      )}
      <GameInfoPanel game={game} now={new Date()} reportAction={reportAction} />
    </div>
  );

  return (
    <article className="flex flex-col gap-6">
      <AnalyticsPageMarker pageType="GAME" gameId={game.id} />
      {isolated ? <CrossOriginIsolatedPage /> : null}
      <JsonLd
        nodes={[
          videoGameJsonLd(game, pageUrl),
          faqPageJsonLd(game.faqs, game.seo),
          isStructuredDataOn(game.seo, 'BreadcrumbList')
            ? breadcrumbJsonLd(breadcrumb, origin, pageUrl)
            : null,
        ]}
        nonce={nonce}
      />
      <Breadcrumb items={breadcrumb} linkComponent={Link} />
      <div className="flex flex-wrap items-start gap-6">
        {features.gameReports ? (
          // One report dialog for the page: "Report a problem" under the game and on the player's
          // problem screens open it (P6-FE-08). Switched off (`features.gameReports`), neither shows.
          <ReportGameProvider game={reportedGameOf(game)} botCheckSiteKey={config.botCheckSiteKey}>
            {playerColumn(<ReportProblemButton />)}
          </ReportGameProvider>
        ) : (
          playerColumn(null)
        )}
        <aside aria-label="More games" className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
          {isolated ? null : (
            <AdSlot config={adsConfig} placement="game_sidebar" pageType="game" game={adGame} />
          )}
          <RelatedPanel games={related} />
        </aside>
      </div>
      <PopularStrip games={popular} currentSlug={game.slug} />
    </article>
  );
}
