'use client';

import type { AdminDashboard, DashboardRecentBuild } from '@zappyo/validation';
import { formatDate } from '@zappyo/utilities';
import { Gamepad2, Plus } from 'lucide-react';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { Button, EmptyState, Skeleton } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { StatusBadge } from '@/components/status-badge';
import { useCan } from '@/hooks/use-can';
import { routes } from '@/lib/routes';

import { useDashboard } from '../api/dashboard.queries';
import { gameStatusLines, isEmptyDashboard, totalGames } from '../lib/dashboard-cards';

const SECTION_TITLE_ID = 'dashboard-numbers-title';

const LINK_CLASS =
  'rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc';

/** "1 game" or "4 games". */
function gamesCount(count: number): string {
  return count === 1 ? '1 game' : `${count} games`;
}

/**
 * The dashboard's numbers (P2-AD-23), for admins with `dashboard.view`: games by status, each linked to the
 * games list filtered by it; builds in progress and failed; and the newest builds, each linked to its page
 * (only for admins who may see games). Loading, failed, empty and filled, like every screen.
 */
export function DashboardNumbers(): JSX.Element {
  return (
    <section aria-labelledby={SECTION_TITLE_ID} className="flex flex-col gap-3">
      <h2 id={SECTION_TITLE_ID} className="text-title-small">
        Games and builds
      </h2>
      <NumbersBody />
    </section>
  );
}

function NumbersBody(): JSX.Element {
  const dashboard = useDashboard();
  if (dashboard.isPending) {
    return (
      <LoadingRegion label="Loading the games and builds">
        <div className="grid gap-3 lg:grid-cols-3">
          <Skeleton className="h-56 rounded-lg" />
          <Skeleton className="h-56 rounded-lg" />
          <Skeleton className="h-56 rounded-lg" />
        </div>
      </LoadingRegion>
    );
  }
  if (dashboard.isError) {
    return (
      <LoadErrorState
        subject="the games and builds"
        error={dashboard.error}
        onRetry={() => void dashboard.refetch()}
        titleLevel={2}
      />
    );
  }
  return isEmptyDashboard(dashboard.data) ? (
    <NoGamesYet />
  ) : (
    <DashboardCards dashboard={dashboard.data} />
  );
}

function NoGamesYet(): JSX.Element {
  const mayCreate = useCan('games.create');
  return (
    <EmptyState
      icon={<Gamepad2 />}
      title="No games yet"
      description="The numbers of games and builds show here once the first game is created."
      titleLevel={2}
      action={
        mayCreate ? (
          <Button asChild variant="accent" size="lg">
            <Link href={routes.newGame()}>
              <Plus aria-hidden="true" />
              New game
            </Link>
          </Button>
        ) : undefined
      }
    />
  );
}

function DashboardCards({ dashboard }: { dashboard: AdminDashboard }): JSX.Element {
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <GamesByStatusCard gamesByStatus={dashboard.gamesByStatus} />
      <BuildsCard inProgress={dashboard.buildsInProgress} failed={dashboard.buildsFailed} />
      {dashboard.recentBuilds === null ? null : (
        <RecentBuildsCard builds={dashboard.recentBuilds} />
      )}
    </div>
  );
}

type CardProps = {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
};

function Card({ id, title, description, children }: CardProps): JSX.Element {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-lg border border-line bg-surf p-4"
    >
      <div className="flex flex-col gap-0.5">
        <h3 id={id} className="text-body font-semibold text-ink">
          {title}
        </h3>
        <p className="text-body-sm text-mute">{description}</p>
      </div>
      {children}
    </section>
  );
}

function GamesByStatusCard({
  gamesByStatus,
}: {
  gamesByStatus: AdminDashboard['gamesByStatus'];
}): JSX.Element {
  return (
    <Card
      id="dashboard-games-title"
      title="Games by status"
      description={`${gamesCount(totalGames(gamesByStatus))} outside the bin.`}
    >
      <ul className="flex flex-col">
        {gameStatusLines(gamesByStatus).map((line) => (
          <li key={line.status}>
            <Link
              href={line.href}
              className={`flex items-center justify-between gap-3 px-2 py-1.5 text-body hover:bg-surf2 ${LINK_CLASS}`}
            >
              <span className="text-ink">{line.label}</span>
              <span data-count className="font-semibold text-ink tabular-nums">
                {line.count}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function BuildsCard({ inProgress, failed }: { inProgress: number; failed: number }): JSX.Element {
  return (
    <Card
      id="dashboard-builds-title"
      title="Builds"
      description="Versions of games that are uploading or being checked, and those that failed."
    >
      <dl className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1 rounded-md bg-surf2 p-3">
          <dt className="text-body-sm text-mute">In progress</dt>
          <dd className="text-title-section text-ink tabular-nums">{inProgress}</dd>
        </div>
        <div className="flex flex-col gap-1 rounded-md bg-surf2 p-3">
          <dt className="text-body-sm text-mute">Failed</dt>
          <dd
            className={`text-title-section tabular-nums ${failed > 0 ? 'text-danger' : 'text-ink'}`}
          >
            {failed}
          </dd>
        </div>
      </dl>
    </Card>
  );
}

function RecentBuildsCard({ builds }: { builds: DashboardRecentBuild[] }): JSX.Element {
  return (
    <Card
      id="dashboard-recent-builds-title"
      title="Latest builds"
      description="The newest uploads. Open one to see its steps and log."
    >
      {builds.length === 0 ? (
        <p className="text-body-sm text-mute">No builds yet.</p>
      ) : (
        <ul className="flex flex-col">
          {builds.map((build) => (
            <li key={build.id}>
              <Link
                href={routes.gameBuild(build.gameId, build.id)}
                className={`flex items-center justify-between gap-3 px-2 py-1.5 hover:bg-surf2 ${LINK_CLASS}`}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-body text-ink">{build.gameTitle}</span>
                  <span className="text-body-sm text-mute">
                    Version {build.versionNumber} ·{' '}
                    {formatDate(build.createdAt, { locale: 'en-GB', timeStyle: 'short' }) ??
                      build.createdAt}
                  </span>
                </span>
                <StatusBadge kind="build" status={build.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
