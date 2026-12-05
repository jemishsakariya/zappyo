import type { Role } from '@zappyo/validation';
import Link from 'next/link';

import type { DataTableColumn } from '@/components/data-table';
import { routes } from '@/lib/routes';

import { BuiltInTag } from './built-in-tag';

export const ROLE_COLUMNS: DataTableColumn<Role>[] = [
  {
    id: 'name',
    header: 'Role',
    card: 'title',
    cell: (role) => (
      <div className="flex flex-col gap-0.5">
        <span className="flex items-center gap-2">
          <Link
            href={routes.role(role.id)}
            className="font-semibold text-ink no-underline hover:underline"
          >
            {role.name}
          </Link>
          {role.isSystem ? <BuiltInTag /> : null}
        </span>
        <span className="text-meta text-mute">{role.description}</span>
      </div>
    ),
  },
  {
    id: 'permissions',
    header: 'Permissions',
    align: 'end',
    widthClass: 'w-32',
    cell: (role) => role.permissions.length,
  },
  {
    id: 'admins',
    header: 'Admins',
    align: 'end',
    widthClass: 'w-28',
    cell: (role) => role.adminCount,
  },
];
