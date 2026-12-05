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
