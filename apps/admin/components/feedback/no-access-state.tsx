import { Lock } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import { Button, EmptyState } from '@zappyo/ui';

import { routes } from '@/lib/routes';

/**
 * What an admin sees on a page their permissions do not open (kyp/adminpanel/roles-and-permissions.md
 * section 6). The panel around it stays, so they are not lost.
 */
export function NoAccessState(): JSX.Element {
  return (
    <EmptyState
      titleLevel={1}
      icon={<Lock />}
      title="You do not have access to this page"
      description="Ask a Super Admin if you need it."
      action={
        <Button asChild variant="accent" size="lg">
          <Link href={routes.dashboard()}>Go to the dashboard</Link>
        </Button>
      }
    />
  );
}
