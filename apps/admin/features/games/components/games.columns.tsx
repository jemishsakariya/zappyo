import { formatDate } from '@zappyo/utilities';
import type { AdminGameListItem } from '@zappyo/validation';
import { Gamepad2 } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import type { DataTableColumn } from '@/components/data-table';
import { StatusBadge } from '@/components/status-badge';
import { routes } from '@/lib/routes';

import { GAME_TYPE_LABELS, failingCheckText, playsText } from '../lib/game-labels';

/** "4 Dec 2026", as a `<time>`. */
function DateCell({ value }: { value: string }): JSX.Element {
  return <time dateTime={value}>{formatDate(value, { locale: 'en-GB' })}</time>;
}

/** The game's icon, or a plain tile while it has none. Decorative: the title names the game. */
function GameIcon({ url }: { url: string | null }): JSX.Element {
  return url === null ? (
    <span className="flex size-10 items-center justify-center rounded-md bg-surf2 text-mute">
      <Gamepad2 aria-hidden="true" className="size-5" />
    </span>
  ) : (
    // A resized variant from the media host; next/image has nothing to optimise.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" loading="lazy" className="size-10 rounded-md object-cover" />
  );
}

/** The flag of an external game whose daily address check keeps failing (P6-AD-10). */
function FailingCheck({ failures }: { failures: number }): JSX.Element | null {
  const text = failingCheckText(failures);
  return text === null ? null : <span className="text-meta text-danger">{text}</span>;
}

/**
 * The game table's columns (kyp/adminpanel/screens.md, `/games`). Every column but the title has a fixed
 * width, and a column joins only when the title keeps at least 160px.
 */
export const GAME_COLUMNS: DataTableColumn<AdminGameListItem>[] = [
  {
    id: 'icon',
    header: 'Icon',
    card: 'hidden',
    widthClass: 'w-18',
    cell: (game) => <GameIcon url={game.iconUrl} />,
  },
  {
    id: 'title',
    header: 'Title',
    card: 'title',
    sortField: 'title',
    cell: (game) => (
      <div className="flex flex-col">
        <Link
          href={routes.game(game.id)}
          className="font-semibold text-ink no-underline hover:underline"
        >
          {game.title}
        </Link>
        <span className="text-meta text-mute">/{game.slug}</span>
      </div>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    card: 'status',
    widthClass: 'w-32',
    cell: (game) => (
      <div className="flex flex-col items-start gap-1">
        <StatusBadge kind="game" status={game.status} />
        {game.isDisabled ? <span className="text-meta text-danger">Disabled</span> : null}
        <FailingCheck failures={game.externalCheckFailures} />
        {game.isFeatured ? (
          <span className="text-meta font-semibold text-acc">Featured</span>
        ) : null}
      </div>
    ),
  },
  {
    id: 'gameType',
    header: 'Type',
    widthClass: 'w-32',
    hideBelow: 'table-992',
    cell: (game) => (game.gameType === null ? 'Not set' : GAME_TYPE_LABELS[game.gameType]),
  },
  {
    id: 'category',
    header: 'Category',
    widthClass: 'w-34',
    cell: (game) => game.primaryCategory?.name ?? 'None',
  },
  {
    id: 'developer',
    header: 'Developer',
    hideBelow: 'table-1504',
    widthClass: 'w-34',
    cell: (game) => (game.developerName === '' ? 'Not set' : game.developerName),
  },
  {
    id: 'activeBuild',
    header: 'Active build',
    widthClass: 'w-28',
    hideBelow: 'table-1344',
    cell: (game) =>
      game.activeBuildVersion === null ? 'None' : `Version ${game.activeBuildVersion}`,
  },
  {
    id: 'processing',
    header: 'Newest build',
    hideBelow: 'table-1136',
    widthClass: 'w-34',
    cell: (game) =>
      game.latestBuildStatus === null ? (
        'No builds'
      ) : (
        <StatusBadge kind="build" status={game.latestBuildStatus} />
      ),
  },
  {
    id: 'plays',
    header: 'Plays',
    sortField: 'playsCount',
    firstSort: 'desc',
    align: 'end',
    widthClass: 'w-32',
    cell: (game) => playsText(game.playsCount),
  },
  {
    id: 'createdAt',
    header: 'Created',
    sortField: 'createdAt',
    firstSort: 'desc',
    hideBelow: 'table-1232',
    widthClass: 'w-30',
    cell: (game) => <DateCell value={game.createdAt} />,
  },
  {
    id: 'updatedAt',
    header: 'Updated',
    sortField: 'updatedAt',
    firstSort: 'desc',
    hideBelow: 'table-864',
    widthClass: 'w-30',
    cell: (game) => <DateCell value={game.updatedAt} />,
  },
];

const IN_BIN_TOO = new Set(['icon', 'title', 'status', 'category']);

/**
 * The bin's columns: the game's icon, title, status and category, and when it went to the bin. A game in the
 * bin cannot be changed, so its `updatedAt` is the time it was moved there: the column sorts by it.
 */
export const BIN_COLUMNS: DataTableColumn<AdminGameListItem>[] = [
  ...GAME_COLUMNS.filter((column) => IN_BIN_TOO.has(column.id)),
  {
    id: 'deletedAt',
    header: 'Moved to the bin',
    sortField: 'updatedAt',
    firstSort: 'desc',
    widthClass: 'w-40',
    cell: (game) =>
      game.deletedAt === null ? 'Not in the bin' : <DateCell value={game.deletedAt} />,
  },
];
