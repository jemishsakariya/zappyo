'use client';

import { Search } from 'lucide-react';
import { useRef, useState, type JSX } from 'react';

import { SEARCH_QUERY_MAX_LENGTH } from '@zappyo/validation';

import { routes } from '@/lib/routes';

/**
 * The header search (ui-ux-design-system.md 7.1): a real form that sends `q` to `/search`, so it works
 * before the page's JavaScript has loaded. The focus ring is drawn on the pill, not the bare input.
 */
type SearchBoxProps = {
  /** Names the search landmark; a page with a second search box gives it its own name. */
  readonly label?: string;
  /** The text the box starts with: the search page fills in its query. */
  readonly initialText?: string;
};

export function SearchBox({
  label = 'Site search',
  initialText = '',
}: SearchBoxProps): JSX.Element {
  const [text, setText] = useState(initialText);
  const input = useRef<HTMLInputElement>(null);

  return (
    <form
      role="search"
      aria-label={label}
      action={routes.search()}
      method="get"
      className="flex h-11 w-full max-w-130 items-center gap-2.5 rounded-pill bg-surf2 pr-1.5 pl-4 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-acc"
    >
      <Search aria-hidden className="size-4 shrink-0 text-mute" />
      <input
        ref={input}
        type="search"
        name="q"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
        aria-label="Search games"
        placeholder="Search games"
        enterKeyHint="search"
        maxLength={SEARCH_QUERY_MAX_LENGTH}
        autoComplete="off"
        className="h-full min-w-0 flex-1 bg-transparent text-body text-ink placeholder:text-mute focus-visible:outline-none [&::-webkit-search-cancel-button]:appearance-none"
      />
      {text === '' ? null : (
        <button
          type="button"
          onClick={() => {
            setText('');
            input.current?.focus();
          }}
          className="h-8 shrink-0 cursor-pointer rounded-pill bg-line px-3 text-meta text-ink"
        >
          Clear
        </button>
      )}
    </form>
  );
}
