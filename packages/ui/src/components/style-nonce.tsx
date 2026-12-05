'use client';

import { setNonce } from 'get-nonce';

type StyleNonceProps = {
  /** The page's CSP nonce, or nothing outside a request (tests). */
  nonce: string | undefined;
};

/**
 * Hands the page's CSP nonce to the helper that Radix uses to add `<style>` elements (the scroll lock of
 * `Dialog` adds one while it is open). Without it that element would break a nonce-based `style-src`.
 * Render it once in the root layout, before anything that can open a dialog. Renders nothing.
 */
export function StyleNonce({ nonce }: StyleNonceProps): null {
  if (nonce !== undefined) {
    setNonce(nonce);
  }
  return null;
}
