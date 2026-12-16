import type { JSX } from 'react';

import { buildConsentModeDefaultScript } from '../lib/consent-mode';

const SCRIPT = buildConsentModeDefaultScript();

type ConsentModeScriptProps = {
  /** The per-request CSP nonce. */
  nonce?: string | undefined;
};

/**
 * Google Consent Mode's defaults, every storage type `denied`, as the first script of `<head>`
 * (ads-and-consent.md section 6, step 1). Built only from constants.
 */
export function ConsentModeScript({ nonce }: ConsentModeScriptProps): JSX.Element {
  return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
