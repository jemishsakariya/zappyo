import { requestNonce } from '@/lib/request-nonce';

import { loadSiteSeo } from '../lib/load-site-seo';

/** What a page needs to write its structured data: the canonical origin and the request's nonce. */
export type StructuredDataContext = {
  origin: string;
  nonce: string | undefined;
};

export async function structuredDataContext(): Promise<StructuredDataContext> {
  const [{ site }, nonce] = await Promise.all([loadSiteSeo(), requestNonce()]);
  return { origin: site.origin, nonce };
}
