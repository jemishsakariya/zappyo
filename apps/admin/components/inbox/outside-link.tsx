import { ExternalLink } from 'lucide-react';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

/** Whether an address the developer gave may be opened: only `http` and `https` (security.md section 7). */
export function isWebAddress(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * An address the developer gave: shown as text, with an "Open" button that opens it in a new tab without
 * the panel as referrer. Any other kind of address stays text.
 */
export function OutsideLink({ url, name }: { url: string; name: string }): JSX.Element {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="break-all">{url}</span>
      {isWebAddress(url) ? (
        <Button asChild variant="soft" size="sm">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            aria-label={`Open ${name} in a new tab`}
          >
            <ExternalLink aria-hidden="true" className="size-4" />
            Open
          </a>
        </Button>
      ) : null}
    </span>
  );
}
