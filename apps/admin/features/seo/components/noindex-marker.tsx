import { SearchX } from 'lucide-react';
import type { JSX } from 'react';

/**
 * The small marker a list shows on an item whose index switch is off (P4-AD-02): it stays on the website
 * but out of search results.
 */
export function NoindexMarker(): JSX.Element {
  return (
    <span
      className="inline-flex items-center gap-1 text-body-sm whitespace-nowrap text-mute"
      title="Search engines are asked not to list this page."
    >
      <SearchX aria-hidden="true" className="size-3.5" />
      Not in search
    </span>
  );
}
