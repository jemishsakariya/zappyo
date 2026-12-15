import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';

import { Breadcrumb, type BreadcrumbItem } from '@zappyo/ui';

import { AdSlot } from '@/features/ads';
import {
  GameActions,
  GameInfoPanel,
  POPULAR_STRIP_SIZE,
  PopularStrip,
  RelatedPanel,
  toPlayableGame,
} from '@/features/game';
import { GamePagePlayer } from '@/features/player';
import { getConfig } from '@/lib/config';
import { robotsFor } from '@/lib/robots';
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
 * Indexed, with its canonical address on the website's own origin. Phase 4 adds the game's own SEO fields
 * (meta title and description, Open Graph, structured data).
 */
export async function generateMetadata({ params }: GamePageProps): Promise<Metadata> {
  const game = await getGame((await params).slug);
  if (game === null) {
    return {};
  }
  return {
    title: game.title,
    description: game.shortDescription,
    robots: robotsFor({ index: true, follow: true }),
    alternates: { canonical: `${getConfig().webOrigin}${routes.game(game.slug)}` },
  };
}

/**
 * The game page (P3-FE-12, prototype-reference.md section 4): the breadcrumb; the player and everything
 * about the game on the left; "More like this" on the right; "Popular right now" below both. The two
 * columns wrap to one when there is no room. The ad slots come with P3-FE-14. Drafts, hidden games and
 * unknown slugs answer 404.
 */
export default async function GamePage({ params }: GamePageProps): Promise<JSX.Element> {
  const { slug } = await params;
  const [game, related, popular] = await Promise.all([
    getGame(slug),
    orNone(listRelatedGames(slug, RELATED_GAMES), [], 'related games'),
    orNone(
      listGames({ sort: 'trending', pageSize: POPULAR_STRIP_SIZE + 1 }).then((page) => page.data),
      [],
      'popular games',
    ),
  ]);
  if (game === null) {
    notFound();
  }
  const config = getConfig();
  const breadcrumb: BreadcrumbItem[] = [
    { label: 'Home', href: routes.home() },
    ...(game.primaryCategory === null
      ? []
      : [{ label: game.primaryCategory.name, href: routes.category(game.primaryCategory.slug) }]),
    { label: game.title },
  ];

  return (
    <article className="flex flex-col gap-6">
      <Breadcrumb items={breadcrumb} linkComponent={Link} />
      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_600px] flex-col gap-6">
          <GamePagePlayer
            key={game.play.gameKey}
            slug={game.slug}
            game={toPlayableGame(game)}
            hosting={{
              gameDomain: config.gameDomain,
              protocol: config.gameDomainProtocol,
              siteOrigin: config.webOrigin,
            }}
            developer={game.developerName}
            actions={<GameActions slug={game.slug} title={game.title} />}
          />
          <AdSlot placement="game_below_player" />
          <GameInfoPanel game={game} now={new Date()} />
        </div>
        <aside aria-label="More games" className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
          <AdSlot placement="game_sidebar" />
          <RelatedPanel games={related} />
        </aside>
      </div>
      <PopularStrip games={popular} currentSlug={game.slug} />
    </article>
  );
}
