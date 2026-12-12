import type { AdminBuildSummary } from '@zappyo/validation';
import { formatDate } from '@zappyo/utilities';
import Link from 'next/link';

import type { DataTableColumn } from '@/components/data-table';
import { ActiveTag, StatusBadge } from '@/components/status-badge';
import { formatFileSize } from '@/lib/format';
import { routes } from '@/lib/routes';

/** The version history's columns (kyp/adminpanel/game-management-flow.md Step 8). */
export const BUILD_HISTORY_COLUMNS: DataTableColumn<AdminBuildSummary>[] = [
  {
    id: 'version',
    header: 'Version',
    card: 'title',
    cell: (build) => (
      <div className="flex flex-col gap-0.5">
        <span className="flex items-center gap-2">
          <Link
            href={routes.gameBuild(build.gameId, build.id)}
            className="font-semibold text-ink no-underline hover:underline"
          >
            Version {build.versionNumber}
          </Link>
          {build.isActive ? <ActiveTag /> : null}
        </span>
        {build.versionNote === '' ? null : (
          <span className="text-meta text-mute">{build.versionNote}</span>
        )}
      </div>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    card: 'status',
    widthClass: 'w-40',
    cell: (build) =>
      build.filesDeletedAt === null ? (
        <StatusBadge kind="build" status={build.status} />
      ) : (
        <span className="text-meta text-mute">Files deleted</span>
      ),
  },
  {
    id: 'size',
    header: 'Size',
    align: 'end',
    widthClass: 'w-28',
    cell: (build) => (build.totalSizeBytes === null ? '—' : formatFileSize(build.totalSizeBytes)),
  },
  {
    id: 'uploadedBy',
    header: 'Uploaded by',
    hideBelow: 'lg',
    cell: (build) => build.uploadedBy?.displayName ?? 'Unknown',
  },
  {
    id: 'uploaded',
    header: 'Uploaded',
    widthClass: 'w-48',
    cell: (build) =>
      formatDate(build.createdAt, { locale: 'en-GB', timeStyle: 'short' }) ?? build.createdAt,
  },
];
