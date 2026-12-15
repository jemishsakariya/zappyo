'use client';

import { ExternalLink } from 'lucide-react';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

/**
 * "View on site" in a page header (P3-AD-08): the item's public page in a new tab. Shown only for an item
 * the website shows; build the address with `publicSite` from `@/lib/routes`.
 */
export function ViewOnSiteLink({ href }: { href: string }): JSX.Element {
  return (
    <Button asChild variant="soft">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="View on site (opens in a new tab)"
      >
        <ExternalLink aria-hidden="true" />
        View on site
      </a>
    </Button>
  );
}
