/*
 * A full page load, not a client-side route change: everything kept in memory (the server-state cache,
 * form drafts, the CSRF token) is thrown away. Used by sign-out. Its own module so tests can replace it.
 */
export function loadPage(url: string): void {
  window.location.replace(url);
}

/**
 * Opens a download link: a short signed address that answers with `Content-Disposition: attachment`, so
 * the browser saves the file and stays on this page (a submission's files, P6-AD-03).
 */
export function startDownload(url: string): void {
  window.location.assign(url);
}
