import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import { PageHeader } from '@/components/layout/page-header';
import { routes } from '@/lib/routes';

import { AdminUsersTable } from './admin-users-table';

/** `/system/admin-users` (kyp/adminpanel/screens.md): every admin account. */
export function AdminUsersScreen(): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Admin users"
        description="The people who can sign in to this panel, and what they may do."
        actions={
          <Button asChild variant="accent">
            <Link href={routes.newAdminUser()}>
              <UserPlus aria-hidden="true" />
              Invite an admin
            </Link>
          </Button>
        }
      />
      <AdminUsersTable />
    </div>
  );
}
