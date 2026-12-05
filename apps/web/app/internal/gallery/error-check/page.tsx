import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';

import { getConfig } from '@/lib/config';

/*
 * For the browser tests of the error page (P1-FE-12): fails while the `zappyo-test-fail` cookie is set.
 * Lives under the gallery, so it answers only when WEB_ENABLE_GALLERY is true (never in production).
 */

export const metadata: Metadata = {
  title: 'Error check',
  robots: { index: false, follow: false },
};

/** Text that must never reach the visitor: tests/system-pages.spec.ts looks for it in the HTML. */
const SECRET_ERROR_TEXT = 'internal-detail-that-must-not-leak';

export default async function ErrorCheckPage(): Promise<JSX.Element> {
  if (!getConfig().galleryEnabled) {
    notFound();
  }
  if ((await cookies()).get('zappyo-test-fail')?.value === '1') {
    throw new Error(`Forced failure: ${SECRET_ERROR_TEXT}`);
  }
  return <h1 className="text-display-list">The page loaded</h1>;
}
