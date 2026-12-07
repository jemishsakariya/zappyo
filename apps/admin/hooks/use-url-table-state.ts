'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import type { z } from 'zod';

import {
  checkedValue,
  filterKeysOf,
  parseTableQuery,
  tableQueryToSearch,
  urlValueText,
  type ListQuerySchema,
} from '@/lib/url-table-state';

/** The state of one list screen, read from and written to the URL (AD-0003). */
export type UrlTableState<Params> = {
  /** Checked values with defaults: pass them to the list query as they are. */
  readonly params: Params;
  /** The search text, or `''`. */
  readonly search: string;
  /** The sort value (`name`, `-updatedAt`), or `null` when the list has no sort. */
  readonly sort: string | null;
  /** The filters that are set, by key, as written in the URL. */
  readonly filters: Readonly<Record<string, string>>;
  /** True when a search or a filter narrows the list ("no results" rather than "nothing yet"). */
  readonly isFiltered: boolean;
  readonly setPage: (page: number) => void;
  readonly setPageSize: (pageSize: number) => void;
  readonly setSort: (sort: string | null) => void;
  readonly setSearch: (text: string) => void;
  readonly setFilter: (key: string, value: string | null) => void;
  /** Removes the search and every filter. */
  readonly clearFilters: () => void;
};

/**
 * The table state of the query string `query`. `navigate` receives the next query string and whether the
 * change should push a history entry (page, page size, sort) or replace it (search, filters). Shared by the
 * URL hook below and by `useLocalTableState`.
 */
export function tableStateOf<Schema extends ListQuerySchema>(
  schema: Schema,
  query: string,
  navigate: (nextQuery: string, history: 'push' | 'replace') => void,
): UrlTableState<z.output<Schema>> {
  const current = new URLSearchParams(query);
  const params = parseTableQuery(schema, current);
  const values: Readonly<Record<string, unknown>> = params;
  const filterKeys = filterKeysOf(schema);

  // A filter with a default (the games list's `deleted: 'exclude'`) is set only when it differs from it.
  const defaults: Readonly<Record<string, unknown>> = parseTableQuery(
    schema,
    new URLSearchParams(),
  );
  const filters: Record<string, string> = {};
  for (const key of filterKeys) {
    const value = values[key];
    if (value !== undefined && value !== null && value !== defaults[key]) {
      filters[key] = urlValueText(value);
    }
  }
  const search = typeof values.q === 'string' ? values.q : '';
  const sort = typeof values.sort === 'string' ? values.sort : null;

  function go(changes: Record<string, unknown>, history: 'push' | 'replace'): void {
    navigate(tableQueryToSearch(schema, { ...values, ...changes }, current).toString(), history);
  }

  const cleared = Object.fromEntries(filterKeys.map((key) => [key, undefined]));

  return {
    params,
    search,
    sort,
    filters,
    isFiltered: search !== '' || Object.keys(filters).length > 0,
    setPage: (page) => {
      go({ page }, 'push');
    },
    setPageSize: (pageSize) => {
      go({ pageSize, page: 1 }, 'push');
    },
    setSort: (nextSort) => {
      go({ sort: nextSort ?? undefined, page: 1 }, 'push');
    },
    setSearch: (text) => {
      go({ q: checkedValue(schema, 'q', text), page: 1 }, 'replace');
    },
    setFilter: (key, value) => {
      go({ [key]: checkedValue(schema, key, value), page: 1 }, 'replace');
    },
    clearFilters: () => {
      go({ ...cleared, q: undefined, page: 1 }, 'replace');
    },
  };
}

/**
 * The one way a list screen reads and writes its page, page size, sort, search and filters
 * (kyp/adminpanel/conventions.md section 2). Feature code never touches `searchParams` itself.
 *
 * Page, page size and sort push a history entry, so Back steps through them; search and filters replace
 * it, so half-typed searches do not fill the history. A new search, filter, sort or page size starts again
 * on page 1.
 */
export function useUrlTableState<Schema extends ListQuerySchema>(
  schema: Schema,
): UrlTableState<z.output<Schema>> {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.toString();

  return useMemo(
    () =>
      tableStateOf(schema, query, (next, history) => {
        const href = next === '' ? pathname : `${pathname}?${next}`;
        if (history === 'push') {
          router.push(href, { scroll: false });
        } else {
          router.replace(href, { scroll: false });
        }
      }),
    [schema, query, pathname, router],
  );
}
