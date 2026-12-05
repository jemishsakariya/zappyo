import { formatDate } from '@zappyo/utilities';
import type { AdminUser } from '@zappyo/validation';
import Link from 'next/link';

import type { DataTableColumn } from '@/components/data-table';
import { StatusBadge } from '@/components/status-badge';
import { routes } from '@/lib/routes';

import { rolesText } from '../lib/admin-user-actions';

/** "4 Dec 2026, 10:15", in the admin's own time zone. */
export function signInText(lastLoginAt: string | null): string {
  if (lastLoginAt === null) {
    return 'Never';
  }
  return formatDate(lastLoginAt, { locale: 'en-GB', timeStyle: 'short' }) ?? 'Never';
}

export const ADMIN_USER_COLUMNS: DataTableColumn<AdminUser>[] = [
  {
    id: 'name',
    header: 'Name',
    card: 'title',
    cell: (admin) => (
      <div className="flex flex-col">
        <Link
          href={routes.adminUser(admin.id)}
          className="font-semibold text-ink no-underline hover:underline"
        >
          {admin.displayName}
        </Link>
        <span className="text-meta text-mute">{admin.email}</span>
      </div>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    card: 'status',
    widthClass: 'w-32',
    cell: (admin) => <StatusBadge kind="adminUser" status={admin.status} />,
  },
  { id: 'roles', header: 'Roles', cell: rolesText },
  {
    id: 'twoFactor',
    header: 'Two-factor',
    hideBelow: 'lg',
    widthClass: 'w-32',
    cell: (admin) => (
      <StatusBadge kind="twoFactor" status={admin.isTwoFactorEnrolled ? 'ON' : 'OFF'} />
    ),
  },
  {
    id: 'lastLoginAt',
    header: 'Last sign-in',
    hideBelow: 'xl',
    widthClass: 'w-48',
    cell: (admin) =>
      admin.lastLoginAt === null ? (
        signInText(null)
      ) : (
        <time dateTime={admin.lastLoginAt}>{signInText(admin.lastLoginAt)}</time>
      ),
  },
];
