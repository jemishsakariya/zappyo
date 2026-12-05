import { ShieldPlus } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import { PageHeader } from '@/components/layout/page-header';
import { routes } from '@/lib/routes';

import { RolesTable } from './roles-table';

/** `/system/roles` (kyp/adminpanel/screens.md): the roles and how many admins hold each. */
export function RolesScreen(): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Roles"
        description="A role is a set of permissions. Give admins roles on the Admin users screen."
        actions={
          <Button asChild variant="accent">
            <Link href={routes.newRole()}>
              <ShieldPlus aria-hidden="true" />
              New role
            </Link>
          </Button>
        }
      />
      <RolesTable />
    </div>
  );
}
