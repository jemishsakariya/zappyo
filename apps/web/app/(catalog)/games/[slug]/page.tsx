import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';

import { Breadcrumb, type BreadcrumbItem } from '@zappyo/ui';

import { FavoriteButton } from '@/features/favorites';
import { toPlayableGame } from '@/features/game';
import { GamePagePlayer } from '@/features/player';
import { getConfig } from '@/lib/config';
import { robotsFor } from '@/lib/robots';
import { routes } from '@/lib/routes';
import { getGame } from '@/services/games.service';

type GamePageProps = {
  params: Promise<{ slug: string }>;
};

/** Not indexed until the full game page arrives (Phase 3): the minimal page has too little to show. */
export async function generateMetadata({ params }: GamePageProps): Promise<Metadata> {
  const game = await getGame((await params).slug);
  if (game === null) {
    return {};
  }
  return {
    title: game.title,
    description: game.shortDescription,
    robots: robotsFor({ index: false, follow: true }),
  };
}

/**
 * The game page, minimal for Phase 2 (P2-FE-13): breadcrumb, the player with its action bar, the title and
 * the short description. Phase 3 adds the rest (kyp/frontend/prototype-reference.md section 4). Drafts,
 * hidden games and unknown slugs answer 404.
 */
export default async function GamePage({ params }: GamePageProps): Promise<JSX.Element> {
  const game = await getGame((await params).slug);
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
    <article className="flex flex-col gap-4">
      <Breadcrumb items={breadcrumb} linkComponent={Link} />
      <GamePagePlayer
        key={game.play.gameKey}
        slug={game.slug}
        game={toPlayableGame(game)}
        hosting={{
          gameDomain: config.gameDomain,
          protocol: config.gameDomainProtocol,
          siteOrigin: config.webOrigin,
        }}
        actions={<FavoriteButton slug={game.slug} />}
      />
      <section className="flex flex-col gap-3 rounded-2xl bg-surf p-7">
        <h1 className="text-display-game">{game.title}</h1>
        <p className="max-w-180 text-body-lg text-mute">{game.shortDescription}</p>
      </section>
    </article>
  );
}
