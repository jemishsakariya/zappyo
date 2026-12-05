import type { Metadata } from 'next';
import Link from 'next/link';
import type { JSX } from 'react';

import { Button, EmptyState } from '@zappyo/ui';

export const metadata: Metadata = { title: 'Page not found' };

/**
 * The 404 screen for unknown admin URLs and every `notFound()`. It answers with a real 404 status and says
 * nothing about whether an item exists that the admin may not see (roles-and-permissions.md section 6).
 */
export default function NotFound(): JSX.Element {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-150 flex-col justify-center p-6">
      <EmptyState
        titleLevel={1}
        title="Page not found"
        description="This page does not exist, or it has moved."
        action={
          <Button asChild variant="accent">
            <Link href="/">Go to the dashboard</Link>
          </Button>
        }
      />
    </main>
  );
}
