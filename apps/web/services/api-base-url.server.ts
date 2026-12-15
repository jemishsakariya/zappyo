import 'server-only';

import { getConfig } from '@/lib/config';

/*
 * Server components and route handlers get this file for `#api-base-url` (the `react-server` condition in
 * package.json `imports`): they reach the API over the private network.
 */

/** The private address of the API, from `API_INTERNAL_URL`. */
export function apiBaseUrl(): string {
  return getConfig().apiInternalUrl;
}

/**
 * Headers only the website's server sends: `X-Website-Secret`, so the API does not count every page render
 * against the server's one IP address (backend BE-0025). Never in a browser bundle: this file is server-only.
 */
export function serverOnlyHeaders(): Readonly<Record<string, string>> {
  const secret = getConfig().apiWebsiteSecret;
  return secret === null ? {} : { 'x-website-secret': secret };
}
