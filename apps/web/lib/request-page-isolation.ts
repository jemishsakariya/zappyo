import { headers } from 'next/headers';

import { PAGE_ISOLATION_HEADER, PAGE_ISOLATION_ON } from './cross-origin-isolation';

/**
 * Whether `proxy.ts` made this page cross-origin isolated (FE-0035): only the game page of an isolated
 * game. The page then shows no ads, as nothing from another site may load on it.
 */
export async function isIsolatedPageRequest(): Promise<boolean> {
  return (await headers()).get(PAGE_ISOLATION_HEADER) === PAGE_ISOLATION_ON;
}
