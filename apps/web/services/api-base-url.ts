/*
 * Client components get this file for `#api-base-url` (package.json `imports`); server components get
 * api-base-url.server.ts. Splitting at the bundler keeps the server-only config, which holds secrets, out of
 * every browser bundle.
 */

/** The base the browser uses: same origin, sent to the API by the proxy (decision 0008). */
export const BROWSER_API_BASE_URL = '/api';

/** The browser sends no server headers: it never knows the website's secret. */
export function serverOnlyHeaders(): Readonly<Record<string, string>> {
  return {};
}

/**
 * `/api` in the browser. A client component calls the API from an effect or an event, never while it is
 * rendered on the server, so there is no server address here.
 */
export function apiBaseUrl(): string {
  if (typeof window === 'undefined') {
    throw new Error(
      'A client component called the API while rendering on the server. Load the data in a server component and pass it down.',
    );
  }
  return BROWSER_API_BASE_URL;
}
