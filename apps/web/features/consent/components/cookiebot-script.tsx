import type { JSX } from 'react';

import {
  COOKIEBOT_SCRIPT_ID,
  COOKIEBOT_SCRIPT_URL,
  cookiebotDomainGroupIdOf,
} from '../lib/cookiebot';

type CookiebotScriptProps = {
  /** The consent settings' `toolId`: Cookiebot's Domain Group ID. */
  readonly toolId: string | null;
  /** The per-request CSP nonce; Cookiebot gives it to the scripts and styles it adds (FE-0036). */
  readonly nonce?: string | undefined;
};

/**
 * Cookiebot's script (P8-FE-13, FE-0036), drawn only with a valid Domain Group ID. `async`, so it never
 * holds up the page; Consent Mode stays denied until it answers. `data-blockingmode="none"`: Zappyo's own
 * code already waits for consent before each script, and Cookiebot's automatic blocking is not fully
 * compatible with a Content Security Policy. `data-consentmode="disabled"`: the `ConsentProvider` is the one
 * part that tells Google's tags what the visitor allows, after Zappyo's own rules.
 */
export function CookiebotScript({ toolId, nonce }: CookiebotScriptProps): JSX.Element | null {
  const domainGroupId = cookiebotDomainGroupIdOf(toolId);
  if (domainGroupId === null) {
    return null;
  }
  return (
    <script
      id={COOKIEBOT_SCRIPT_ID}
      src={COOKIEBOT_SCRIPT_URL}
      data-cbid={domainGroupId}
      data-blockingmode="none"
      data-consentmode="disabled"
      nonce={nonce}
      async
    />
  );
}
