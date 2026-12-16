import { headers } from 'next/headers';

import { NONCE_HEADER } from './security-headers';

/**
 * The Content Security Policy nonce of this request, set by `proxy.ts` for every page. Inline scripts carry
 * it (Next.js puts the same one on its own); `undefined` only when the proxy did not run.
 */
export async function requestNonce(): Promise<string | undefined> {
  return (await headers()).get(NONCE_HEADER) ?? undefined;
}
