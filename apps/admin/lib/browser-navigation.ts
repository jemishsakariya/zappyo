/*
 * A full page load, not a client-side route change: everything kept in memory (the server-state cache,
 * form drafts, the CSRF token) is thrown away. Used by sign-out. Its own module so tests can replace it.
 */
export function loadPage(url: string): void {
  window.location.replace(url);
}
