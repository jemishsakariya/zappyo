import type { PublicGameSummary } from '@zappyo/validation';
import {
  Breadcrumb,
  Button,
  EmptyState,
  Pagination,
  SortSwitch,
  type BreadcrumbItem,
} from '@zappyo/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { JSX, ReactNode } from 'react';

import { routes, type GameSort } from '@/lib/routes';

import { isBeyondLastPage } from '../lib/list-query';
import { sortOptions } from '../lib/sort-options';

import { GameGrid } from './game-grids';
import { ListBanner } from './list-banner';

/** The in-feed ad shows only on a list longer than this (prototype-reference.md section 3). */
export const AD_SLOT_MIN_GAMES = 7;

export type ListPageProps = {
  /** From Home to this list; the last item is this list (plain text). */
  breadcrumb: readonly BreadcrumbItem[];
  title: string;
  description?: string;
  /** The banner's hue: the category's, or the list's fixed one. */
  hue: number | null;
  /** The sort switch; left out on lists with one order (collections, favorites, recently played). */
  sort?: { current: GameSort; hrefForSort: (sort: GameSort) => string } | undefined;
  /** Drawn under the banner: the category's tag pills, or the search page's search box. */
  pills?: ReactNode;
  games: readonly PublicGameSummary[];
  /** Page links; a page beyond the last is a 404. Left out on lists that are not paged. */
  pagination?: { currentPage: number; totalPages: number; hrefForPage: (page: number) => string };
  /** What an empty list says. The action defaults to "Browse all games". */
  empty: { title: string; description: string; action?: ReactNode };
  /** The in-feed ad (P3-FE-14), drawn under the grid when the list is long enough. */
  adSlot?: ReactNode;
  /** The card markers, for example the favourite heart. */
  markerFor?: (game: PublicGameSummary) => ReactNode;
  /** Blocks after the pagination, such as the category's "About" panel. */
  children?: ReactNode;
};

/**
 * The one list page layout (prototype-reference.md section 3): breadcrumb, banner with the sort switch,
 * optional pills, the game grid or the empty state, the ad slot, the pagination and any extra blocks.
 * Every list page draws itself through this, from props.
 */
export function ListPage({
  breadcrumb,
  title,
  description,
  hue,
  sort,
  pills,
  games,
  pagination,
  empty,
  adSlot,
  markerFor,
  children,
}: ListPageProps): JSX.Element {
  if (pagination !== undefined && isBeyondLastPage(pagination.currentPage, pagination.totalPages)) {
    notFound();
  }

  return (
    <div className="flex flex-col gap-5">
      <Breadcrumb items={breadcrumb} linkComponent={Link} />
      <ListBanner title={title} description={description} hue={hue}>
        {sort === undefined ? undefined : (
          <SortSwitch
            options={sortOptions(sort.hrefForSort)}
            currentValue={sort.current}
            linkComponent={Link}
          />
        )}
      </ListBanner>
      {pills}
      {games.length === 0 ? (
        <EmptyState
          title={empty.title}
          description={empty.description}
          action={
            empty.action ?? (
              <Button asChild variant="accent" size="lg">
                <Link href={routes.games()}>Browse all games</Link>
              </Button>
            )
          }
        />
      ) : (
        <GameGrid games={games} markerFor={markerFor} priorityFirst />
      )}
      {games.length >= AD_SLOT_MIN_GAMES ? adSlot : null}
      {pagination === undefined ? null : (
        <Pagination
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          hrefForPage={pagination.hrefForPage}
          linkComponent={Link}
        />
      )}
      {children}
    </div>
  );
}
