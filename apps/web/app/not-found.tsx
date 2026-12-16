import type { Metadata } from 'next';
import Link from 'next/link';
import type { JSX } from 'react';

import { Button, EmptyState } from '@zappyo/ui';

import { SearchBox } from '@/features/navigation';
import { unindexedPageMetadata } from '@/features/seo';
import { routes } from '@/lib/routes';

export function generateMetadata(): Promise<Metadata> {
  return unindexedPageMetadata({
    title: 'Page not found',
    description: 'This page does not exist or has moved. Find a game to play from the home page.',
    path: null,
    follow: true,
  });
}

/**
 * The 404 page for unknown URLs and every `notFound()` (routing-and-rendering.md section 6). It keeps the
 * shell and answers with a real 404 status. Phase 3 adds links to popular games.
 */
export default function NotFound(): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <EmptyState
        titleLevel={1}
        title="We couldn't find that page"
        description="The link may be old, or the page may have moved. Search for a game or start from the home page."
        action={
          <Button asChild variant="accent" size="lg">
            <Link href={routes.home()}>Go to the home page</Link>
          </Button>
        }
      />
      <div className="flex justify-center">
        <SearchBox label="Find a game" />
      </div>
    </div>
  );
}
