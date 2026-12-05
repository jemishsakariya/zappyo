/*
 * The page a request asked for, so the guards can send the admin back to it after signing in. proxy.ts
 * always overwrites the header (a value sent by the browser is never kept), and the sign-in screens check
 * it again with `safeNextPath`.
 */

export const REQUEST_PATH_HEADER = 'x-admin-path';

/** `/games?page=2`: the path and query, without Next.js's own `_rsc` marker. */
export function requestPathOf(url: URL): string {
  const search = new URLSearchParams(url.search);
  search.delete('_rsc');
  const query = search.toString();
  return query === '' ? url.pathname : `${url.pathname}?${query}`;
}
