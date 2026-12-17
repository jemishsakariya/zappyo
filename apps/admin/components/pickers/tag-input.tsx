'use client';

import type { CatalogueRef } from '@zappyo/validation';
import { Plus, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type JSX, type RefObject } from 'react';

import { Input } from '@zappyo/ui';

import { SEARCH_DEBOUNCE_MS } from '@/components/data-table/data-table-toolbar';
import { FieldMessage, messageIdOf } from '@/components/form/field-message';

import { SHOWN_TAG_MATCHES } from './catalogue';
import { useTagSearch } from './catalogue.queries';

type TagInputProps = {
  /** The id of the group, for focus on an error. */
  id: string;
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  /** The chosen tags, in the order they were added. */
  value: readonly CatalogueRef[];
  onChange: (value: CatalogueRef[]) => void;
  onBlur?: (() => void) | undefined;
  /** The most tags that may be chosen. */
  max: number;
  /** Shown, not changeable: no search, so nothing is read that the admin may not read. */
  readOnly?: boolean | undefined;
};

/**
 * Chooses tags (kyp/adminpanel/screens.md, the game Basic tab): the chosen tags with Remove on each, then a
 * search whose matches are added with one click. Tags are made on the tags screen, not here. Adding or
 * removing a tag removes the button that did it, so focus goes back to the search (or, with the most tags
 * chosen, to the group), never to the page itself (P8-AD-03).
 */
export function TagInput({
  id,
  label,
  hint,
  error,
  value,
  onChange,
  onBlur,
  max,
  readOnly = false,
}: TagInputProps): JSX.Element {
  const isFull = value.length >= max;
  const group = useRef<HTMLFieldSetElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    if (changes > 0) {
      (search.current ?? group.current)?.focus();
    }
  }, [changes]);

  function choose(tags: CatalogueRef[]): void {
    onChange(tags);
    setChanges((count) => count + 1);
  }

  return (
    <fieldset
      ref={group}
      id={id}
      tabIndex={-1}
      aria-describedby={messageIdOf(id, hint, error)}
      aria-invalid={error === undefined ? undefined : true}
      className="flex flex-col gap-3 outline-none"
    >
      <legend className="mb-1.5 text-body-sm font-semibold text-ink">{label}</legend>
      {value.length === 0 ? (
        <p className="text-body-sm text-mute">No tag chosen yet.</p>
      ) : (
        <ul aria-label="Chosen tags" className="flex flex-wrap gap-2">
          {value.map((tag) => (
            <li
              key={tag.id}
              className="inline-flex h-8 items-center gap-1 rounded-pill bg-surf2 pr-1 pl-3 text-meta"
            >
              {tag.name}
              {readOnly ? (
                <span className="pr-2" />
              ) : (
                <button
                  type="button"
                  aria-label={`Remove ${tag.name}`}
                  className="inline-flex size-6 items-center justify-center rounded-pill text-mute hover:bg-surf hover:text-ink focus-visible:outline-2 focus-visible:outline-acc"
                  onBlur={onBlur}
                  onClick={() => {
                    choose(value.filter((item) => item.id !== tag.id));
                  }}
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && isFull ? (
        <p className="text-body-sm text-mute">{`A game has at most ${String(max)} tags. Remove one to add another.`}</p>
      ) : null}
      {readOnly || isFull ? null : (
        <TagSearch
          chosen={value}
          searchRef={search}
          onBlur={onBlur}
          onAdd={(tag) => {
            choose([...value, tag]);
          }}
        />
      )}
      <FieldMessage id={id} error={error} hint={hint} />
    </fieldset>
  );
}

type TagSearchProps = {
  chosen: readonly CatalogueRef[];
  searchRef: RefObject<HTMLInputElement | null>;
  onAdd: (tag: CatalogueRef) => void;
  onBlur?: (() => void) | undefined;
};

/** A search box, debounced, and the matching tags not chosen yet, each added with one click. */
function TagSearch({ chosen, searchRef, onAdd, onBlur }: TagSearchProps): JSX.Element {
  const searchId = useId();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(text.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [text]);
  const search = useTagSearch(query);
  const page = search.data?.data ?? [];
  const matches = page.filter((tag) => !chosen.some((item) => item.id === tag.id));
  const hasMore =
    (search.data?.meta.total ?? 0) > page.length || matches.length > SHOWN_TAG_MATCHES;

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={searchId} className="text-body-sm font-semibold text-ink">
        Find a tag to add
      </label>
      <Input
        ref={searchRef}
        id={searchId}
        type="search"
        value={text}
        autoComplete="off"
        maxLength={100}
        placeholder="Name or slug"
        onBlur={onBlur}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      {search.isPending ? <p className="text-body-sm text-mute">Searching…</p> : null}
      {search.isError ? (
        <p role="alert" className="text-body-sm text-danger">
          The tags could not load. Type again to retry.
        </p>
      ) : null}
      {search.isSuccess && matches.length === 0 ? (
        <p className="text-body-sm text-mute">No other tag matches.</p>
      ) : null}
      {matches.length === 0 ? null : (
        <ul aria-label="Matching tags" className="flex flex-wrap gap-2">
          {matches.slice(0, SHOWN_TAG_MATCHES).map((tag) => (
            <li key={tag.id}>
              <button
                type="button"
                aria-label={`Add ${tag.name}`}
                className="inline-flex h-8 items-center gap-1 rounded-pill border border-line px-3 text-meta hover:bg-surf2 focus-visible:outline-2 focus-visible:outline-acc"
                onClick={() => {
                  onAdd({ id: tag.id, slug: tag.slug, name: tag.name });
                }}
              >
                <Plus aria-hidden="true" className="size-3.5" />
                {tag.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {hasMore ? (
        <p className="text-meta text-mute">More tags match. Type more of the name to find one.</p>
      ) : null}
    </div>
  );
}
