'use client';

import { Search } from 'lucide-react';
import { useRef, useState, type JSX } from 'react';

import { cn } from '@zappyo/ui';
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
  /**
   * The header's box on a phone (P3-FE-17): a 44px magnifier pill that opens across the header while the
   * field has focus. Pure CSS, so it works before the page's JavaScript has loaded.
   */
  readonly collapsesOnPhone?: boolean;
};

export function SearchBox({
  label = 'Site search',
  initialText = '',
  collapsesOnPhone = false,
}: SearchBoxProps): JSX.Element {
  const [text, setText] = useState(initialText);
  const input = useRef<HTMLInputElement>(null);

  return (
    <form
      role="search"
      aria-label={label}
      action={routes.search()}
      method="get"
      className={cn(
        'group flex h-11 w-full max-w-130 items-center gap-2.5 rounded-pill bg-surf2 pr-1.5 pl-4 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-acc',
        collapsesOnPhone &&
          'max-tablet:relative max-tablet:w-11 max-tablet:shrink-0 max-tablet:justify-center max-tablet:px-0 max-tablet:focus-within:absolute max-tablet:focus-within:inset-x-4 max-tablet:focus-within:top-2.5 max-tablet:focus-within:z-10 max-tablet:focus-within:w-auto max-tablet:focus-within:justify-start max-tablet:focus-within:pr-1.5 max-tablet:focus-within:pl-4',
      )}
    >
      <Search aria-hidden className="pointer-events-none size-4 shrink-0 text-mute" />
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
        className={cn(
          'h-full min-w-0 flex-1 bg-transparent text-body text-ink placeholder:text-mute focus-visible:outline-none [&::-webkit-search-cancel-button]:appearance-none',
          // Collapsed, the hidden field covers the pill, so a tap anywhere on it opens the search.
          collapsesOnPhone &&
            'max-tablet:absolute max-tablet:inset-0 max-tablet:opacity-0 max-tablet:group-focus-within:static max-tablet:group-focus-within:opacity-100',
        )}
      />
      {text === '' ? null : (
        <button
          type="button"
          onClick={() => {
            setText('');
            input.current?.focus();
          }}
          className={cn(
            'relative h-8 shrink-0 cursor-pointer touch-target rounded-pill bg-line px-3 text-meta text-ink',
            collapsesOnPhone && 'max-tablet:hidden max-tablet:group-focus-within:block',
          )}
        >
          Clear
        </button>
      )}
    </form>
  );
}
