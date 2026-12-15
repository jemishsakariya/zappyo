'use client';

import type { AdminGame } from '@zappyo/validation';
import Link from 'next/link';
import { useId, type JSX } from 'react';

import { toast } from '@/components/feedback/toast-store';
import { FormSection, Switch } from '@/components/form';
import { useHomepageSections } from '@/features/homepage';
import { useCan } from '@/hooks/use-can';
import { routes } from '@/lib/routes';
import { isApiError } from '@/services/api-error';

import { useFetchLatestGame, useSetFeatured } from '../api/games.queries';
import { FEATURE_NEEDS_PUBLISHED, featuredToast, mayFeature } from '../lib/featuring';

const CHANGED_ELSEWHERE =
  'This game was changed by someone else. The page has been refreshed: try again.';

/** The hand-picked homepage sections that list the game, for an admin who may see the homepage. */
function HomepagePlacement({ gameId }: { gameId: string }): JSX.Element {
  const sections = useHomepageSections();
  if (sections.isPending) {
    return <p className="text-body-sm text-mute">Reading the homepage sections…</p>;
  }
  if (sections.isError) {
    return <p className="text-body-sm text-mute">The homepage sections could not be read.</p>;
  }
  const listing = sections.data.filter((section) =>
    section.games.some((game) => game.id === gameId),
  );
  return (
    <p className="text-body-sm text-ink">
      {listing.length === 0
        ? 'No hand-picked homepage section lists this game. '
        : `Hand-picked in: ${listing.map((section) => section.title).join(', ')}. `}
      <Link href={routes.homepage()}>Change the homepage</Link>
    </p>
  );
}

/**
 * The Publication tab's "On the website" part (P3-AD-06): the featured switch (`games.edit`, decision
 * AD-0012), the hand-picked homepage sections that list the game, and where the manual order is set.
 */
export function GameFeaturedSection({
  game,
  canEdit,
}: {
  game: AdminGame;
  canEdit: boolean;
}): JSX.Element {
  const setFeatured = useSetFeatured();
  const fetchLatestGame = useFetchLatestGame();
  const mayManageHomepage = useCan('homepage.manage');
  const labelId = useId();
  const hintId = useId();
  // A featured game can always be unfeatured; only a published one can be featured.
  const blocked = !game.isFeatured && !mayFeature(game);

  function change(isFeatured: boolean): void {
    setFeatured
      .mutateAsync({ gameId: game.id, isFeatured, updatedAt: game.updatedAt })
      .then(
        () => {
          toast.success(featuredToast(game.title, isFeatured));
        },
        async (error: unknown) => {
          if (isApiError(error, 'STALE_UPDATE')) {
            await fetchLatestGame(game.id).catch(() => null);
            toast.error(error, CHANGED_ELSEWHERE);
            return;
          }
          toast.error(error, 'The change could not be saved. Please try again.');
        },
      )
      .catch(() => undefined);
  }

  return (
    <FormSection
      title="On the website"
      description="Featured games come first in the homepage's Featured section and can be its large tile."
    >
      <div className="flex items-start gap-3">
        <Switch
          checked={game.isFeatured}
          onCheckedChange={change}
          disabled={!canEdit || blocked || setFeatured.isPending}
          aria-labelledby={labelId}
          aria-describedby={hintId}
        />
        <div className="flex flex-col gap-1">
          <span id={labelId} className="text-body font-medium text-ink">
            Featured
          </span>
          <p id={hintId} className="text-body-sm text-mute">
            {blocked ? FEATURE_NEEDS_PUBLISHED : 'Shown first among the featured games.'}
          </p>
        </div>
      </div>
      {mayManageHomepage ? <HomepagePlacement gameId={game.id} /> : null}
      <p className="text-body-sm text-mute">
        The order of games on the website is set in the games list, with{' '}
        <Link href={routes.games()}>Change the order</Link>.
      </p>
    </FormSection>
  );
}
