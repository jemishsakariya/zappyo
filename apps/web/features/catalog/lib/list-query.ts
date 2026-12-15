import { DEFAULT_GAME_SORT, GAME_SORTS, type GameSort } from '@/lib/routes';

/*
 * The one parser of list URLs (kyp/frontend/routing-and-rendering.md section 4): `?page=` and `?sort=`.
 * A bad value becomes the default; unknown parameters are ignored. Whether a page is beyond the last is
 * known only after the API answers, so the page checks that itself (`isBeyondLastPage`).
 */

/** What Next.js gives a page as `searchParams`. */
export type SearchParams = Readonly<Record<string, string | readonly string[] | undefined>>;

export type ListQuery = { page: number; sort: GameSort };

/** The largest page number the website asks for; anything bigger reads as page 1. */
const PAGE_MAX = 10_000;

function firstValue(value: string | readonly string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : value?.[0];
}

/** `page` as a whole number from 1; anything else (`0`, `-2`, `2.5`, `abc`, `1e3`) is page 1. */
export function parsePage(value: string | readonly string[] | undefined): number {
  const text = firstValue(value);
  if (text === undefined || !/^[1-9]\d*$/.test(text)) {
    return 1;
  }
  const page = Number(text);
  return page > PAGE_MAX ? 1 : page;
}

/** `sort` when it is one of the list's sorts; otherwise the list's default. */
export function parseSort(
  value: string | readonly string[] | undefined,
  defaultSort: GameSort = DEFAULT_GAME_SORT,
): GameSort {
  const text = firstValue(value);
  return GAME_SORTS.find((sort) => sort === text) ?? defaultSort;
}

/** `page` and `sort` of a game list. */
export function parseListQuery(
  searchParams: SearchParams,
  defaultSort: GameSort = DEFAULT_GAME_SORT,
): ListQuery {
  return {
    page: parsePage(searchParams.page),
    sort: parseSort(searchParams.sort, defaultSort),
  };
}

/** A page past the last one is a 404 (page 1 of an empty list is not: it shows the empty state). */
export function isBeyondLastPage(page: number, totalPages: number): boolean {
  return page > 1 && page > totalPages;
}
