import type { JSX } from 'react';

import { cutForPreview, DESCRIPTION_ADVISED_LENGTH, TITLE_ADVISED_LENGTH } from '../lib/seo-fields';

type SearchPreviewProps = {
  /** The page's whole title, template applied. */
  title: string;
  /** The page's address as search engines list it. */
  url: string;
  description: string;
  /** "Search preview" by default; a heading of its own where a page shows several. */
  label?: string | undefined;
};

/**
 * How a page may look in search results (P4-AD-01): its address, its title and its description, cut where
 * search engines usually cut them. Only an estimate: each search engine decides for itself.
 */
export function SearchPreview({
  title,
  url,
  description,
  label = 'Search preview',
}: SearchPreviewProps): JSX.Element {
  return (
    <figure className="flex flex-col gap-2" aria-label={label}>
      <figcaption className="text-meta font-semibold text-mute">{label}</figcaption>
      <div className="flex flex-col gap-1 rounded-md border border-line bg-surf2 p-4">
        <p className="truncate text-meta text-mute" data-testid="search-preview-url">
          {url}
        </p>
        <p className="text-body font-semibold text-info" data-testid="search-preview-title">
          {cutForPreview(title, TITLE_ADVISED_LENGTH)}
        </p>
        <p className="text-body-sm text-ink" data-testid="search-preview-description">
          {description === ''
            ? 'No description yet.'
            : cutForPreview(description, DESCRIPTION_ADVISED_LENGTH)}
        </p>
      </div>
      <p className="text-meta text-mute">
        An estimate: each search engine decides for itself how to show a page.
      </p>
    </figure>
  );
}
