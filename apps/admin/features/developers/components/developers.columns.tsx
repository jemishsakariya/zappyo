import type { AdminDeveloperListItem } from '@zappyo/validation';
import Link from 'next/link';

import type { DataTableColumn } from '@/components/data-table';
import { StatusBadge } from '@/components/status-badge';
import { routes } from '@/lib/routes';

import { dayText } from '../lib/developers';

/** The developers list's columns (P6-AD-11). The studio's name opens its page. */
export const DEVELOPER_COLUMNS: DataTableColumn<AdminDeveloperListItem>[] = [
  {
    id: 'name',
    header: 'Developer',
    card: 'title',
    sortField: 'name',
    cell: (developer) => (
      <div className="flex min-w-0 flex-col">
        <Link
          href={routes.developer(developer.id)}
          className="font-semibold break-words text-ink no-underline hover:underline"
        >
          {developer.name}
        </Link>
        {developer.contactName === '' ? null : (
          <span className="text-meta break-words text-mute">{developer.contactName}</span>
        )}
      </div>
    ),
  },
  {
    id: 'email',
    header: 'Email',
    cell: (developer) => (
      <div className="flex min-w-0 flex-col items-start gap-1">
        <span className="break-all">{developer.email}</span>
        <StatusBadge
          kind="emailVerification"
          status={developer.isEmailVerified ? 'VERIFIED' : 'UNVERIFIED'}
        />
      </div>
    ),
  },
  {
    id: 'submissionsCount',
    header: 'Submissions',
    widthClass: 'w-32',
    cell: (developer) => String(developer.submissionsCount),
  },
  {
    id: 'gamesCount',
    header: 'Games',
    widthClass: 'w-24',
    cell: (developer) => String(developer.gamesCount),
  },
  {
    id: 'lastSubmissionAt',
    header: 'Last submission',
    sortField: 'lastSubmissionAt',
    firstSort: 'desc',
    hideBelow: 'lg',
    widthClass: 'w-40',
    cell: (developer) =>
      developer.lastSubmissionAt === null ? (
        dayText(null)
      ) : (
        <time dateTime={developer.lastSubmissionAt}>{dayText(developer.lastSubmissionAt)}</time>
      ),
  },
  {
    id: 'createdAt',
    header: 'First seen',
    sortField: 'createdAt',
    firstSort: 'desc',
    hideBelow: 'xl',
    widthClass: 'w-36',
    cell: (developer) => <time dateTime={developer.createdAt}>{dayText(developer.createdAt)}</time>,
  },
];
