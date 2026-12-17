'use client';

import { Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type JSX, type RefObject } from 'react';

import { Input, Select } from '@zappyo/ui';

import type { UrlTableState } from '@/hooks/use-url-table-state';

import type { DataTableFilter } from './types';

/** How long the search waits after the last key before it changes the URL (conventions.md section 2). */
export const SEARCH_DEBOUNCE_MS = 300;

type SearchBoxProps = {
  label: string;
  /** The search in the URL. */
  value: string;
  onSearch: (text: string) => void;
};

/** Whether a key press belongs to a field, a dialog or an editor, where `/` is just a character. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.isContentEditable ||
    target.closest('input, textarea, select, [role="dialog"], [role="alertdialog"]') !== null
  );
}

/**
 * `/` focuses the table's search (kyp/adminpanel/ui-ux.md section 13), unless the admin is typing or a
 * dialog is open. On a screen with two tables the first search takes it.
 */
function useSlashFocuses(input: RefObject<HTMLInputElement | null>): void {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (
        event.key !== '/' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented ||
        isTypingTarget(event.target) ||
        document.querySelector('[role="dialog"], [role="alertdialog"]') !== null
      ) {
        return;
      }
      event.preventDefault();
      input.current?.focus();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [input]);
}

/** The search field: it keeps what is typed, and sends it 300 ms after the last key. */
function SearchBox({ label, value, onSearch }: SearchBoxProps): JSX.Element {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useSlashFocuses(input);
  const [text, setText] = useState(value);
  // The URL changed from elsewhere (Back, Clear all): show it, unless it is what was just typed.
  const [shownValue, setShownValue] = useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    if (value !== text.trim()) {
      setText(value);
    }
  }

  useEffect(() => {
    if (text.trim() === value) {
      return undefined;
    }
    const timer = setTimeout(() => {
      onSearch(text);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [text, value, onSearch]);

  return (
    <div className="relative w-full md:w-72">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-mute"
      />
      <Input
        ref={input}
        id={id}
        type="search"
        value={text}
        placeholder={label}
        className="pl-10"
        onChange={(event) => {
          setText(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            onSearch(text);
          }
        }}
      />
    </div>
  );
}

type DataTableToolbarProps<Params> = {
  state: UrlTableState<Params>;
  searchLabel?: string | undefined;
  filters: readonly DataTableFilter[];
};

/**
 * Above the table (kyp/adminpanel/ui-ux.md section 4): search on the left, filters next to it, and the
 * active search and filters as removable chips with "Clear all".
 */
export function DataTableToolbar<Params>({
  state,
  searchLabel,
  filters,
}: DataTableToolbarProps<Params>): JSX.Element | null {
  const idPrefix = useId();
  if (searchLabel === undefined && filters.length === 0) {
    return null;
  }

  const chips: Array<{ key: string; text: string; remove: () => void }> = [];
  if (state.search !== '') {
    chips.push({
      key: 'q',
      text: `Search: ${state.search}`,
      remove: () => {
        state.setSearch('');
      },
    });
  }
  for (const filter of filters) {
    const value = state.filters[filter.key];
    if (value !== undefined) {
      const option = filter.options.find((candidate) => candidate.value === value);
      chips.push({
        key: filter.key,
        text: `${filter.label}: ${option?.label ?? value}`,
        remove: () => {
          state.setFilter(filter.key, null);
        },
      });
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {searchLabel === undefined ? null : (
          <SearchBox label={searchLabel} value={state.search} onSearch={state.setSearch} />
        )}
        {filters.map((filter) => {
          const id = `${idPrefix}-${filter.key}`;
          return (
            <div key={filter.key} className="w-full md:w-48">
              <label htmlFor={id} className="sr-only">
                {filter.label}
              </label>
              <Select
                id={id}
                value={state.filters[filter.key] ?? ''}
                onChange={(event) => {
                  state.setFilter(
                    filter.key,
                    event.target.value === '' ? null : event.target.value,
                  );
                }}
              >
                <option value="">{filter.unsetLabel ?? `${filter.label}: all`}</option>
                {filter.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
          );
        })}
      </div>
      {chips.length === 0 ? null : (
        <ul aria-label="Active filters" className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <li key={chip.key}>
              <button
                type="button"
                aria-label={`Remove ${chip.text}`}
                onClick={chip.remove}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-pill border border-line bg-surf px-3 text-meta font-semibold text-ink hover:border-ink"
              >
                {chip.text}
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={state.clearFilters}
              className="cursor-pointer px-2 text-meta font-semibold text-acc underline underline-offset-2"
            >
              Clear all
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
