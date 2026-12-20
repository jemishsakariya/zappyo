/**
 * The hosts each provider needs in the website's Content Security Policy (P5-FE-13; ads-and-consent.md
 * section 4). The website adds a provider's hosts only while the provider is on (`adSources` of the public
 * settings), so a disabled provider adds nothing.
 *
 * - `internal_promo` and `test` load nothing from outside: campaign images come from our media host, which
 *   the policy already allows.
 * - `h5_games_ads` runs inside the game document, not the website (decision 0027 point 8), so the website
 *   needs none of its hosts; the game document's own policy gets them when that wiring is built.
 * - `adsense_display`: Google's AdSense hosts. Google's own CSP guide
 *   (support.google.com/adsense/answer/16283098) recommends a nonce with `'strict-dynamic'` rather than a
 *   host list; this list is our best reading of the hosts the ad code uses and must be checked against the
 *   report-only reports once AdSense serves live ads (P5-FE-07, blocked on approval).
 * - `COOKIEBOT` (P8-FE-13, FE-0036): the hosts of Cookiebot's own CSP guide
 *   (support.cookiebot.com/hc/en-us/articles/360018907220). Its guide pairs a nonce with
 *   `'strict-dynamic'`; our policy names hosts instead, so the two hosts its script loads more scripts from
 *   (`consent.` for the banner, `consentcdn.` for the configuration) are script sources too.
 */
import type { AdProviderKey, ConsentTool } from '@zappyo/validation';

/** The extra sources of one provider, per CSP directive. */
export interface ProviderCspSources {
  readonly scriptSources: readonly string[];
  readonly frameSources: readonly string[];
  readonly imageSources: readonly string[];
  readonly connectSources: readonly string[];
}

const NONE: ProviderCspSources = {
  scriptSources: [],
  frameSources: [],
  imageSources: [],
  connectSources: [],
};

const GOOGLE_ADSENSE: ProviderCspSources = {
  scriptSources: [
    'https://pagead2.googlesyndication.com',
    'https://*.googlesyndication.com',
    'https://*.adtrafficquality.google',
  ],
  frameSources: [
    'https://googleads.g.doubleclick.net',
    'https://*.googlesyndication.com',
    'https://*.doubleclick.net',
    'https://www.google.com',
    'https://*.adtrafficquality.google',
  ],
  imageSources: [
    'https://*.googlesyndication.com',
    'https://*.doubleclick.net',
    'https://*.google.com',
    'https://*.adtrafficquality.google',
  ],
  connectSources: [
    'https://pagead2.googlesyndication.com',
    'https://*.doubleclick.net',
    'https://*.adtrafficquality.google',
  ],
};

/** Each provider's sources in the website's policy. */
export const PROVIDER_CSP_SOURCES: { readonly [Key in AdProviderKey]: ProviderCspSources } = {
  internal_promo: NONE,
  adsense_display: GOOGLE_ADSENSE,
  h5_games_ads: NONE,
};

/** Where Cookiebot's script and banner come from (`.com`: Cookiebot's default, not its EU CDN). */
export const COOKIEBOT_ORIGIN = 'https://consent.cookiebot.com';
const COOKIEBOT_CDN_ORIGIN = 'https://consentcdn.cookiebot.com';

const COOKIEBOT: ProviderCspSources = {
  scriptSources: [COOKIEBOT_ORIGIN, COOKIEBOT_CDN_ORIGIN],
  // The CDN frame keeps the visitor's answer across the site's subdomains.
  frameSources: [COOKIEBOT_CDN_ORIGIN],
  // The banner's "Powered by" image and the floating widget's icon.
  imageSources: ['https://imgsct.cookiebot.com', COOKIEBOT_CDN_ORIGIN],
  // The answer is logged with Cookiebot; the banner's texts come from the CDN.
  connectSources: [COOKIEBOT_ORIGIN, COOKIEBOT_CDN_ORIGIN],
};

/** Each consent tool's sources. The `STUB` banner is our own code. */
export const CONSENT_TOOL_CSP_SOURCES: { readonly [Tool in ConsentTool]: ProviderCspSources } = {
  NONE,
  COOKIEBOT,
  STUB: NONE,
};

/** The sources of the enabled providers and the consent tool together, each source once, in order. */
export function adCspSources(sources: {
  readonly providers: readonly AdProviderKey[];
  readonly consentTool: ConsentTool;
}): ProviderCspSources {
  const parts = [
    ...sources.providers.map((provider) => PROVIDER_CSP_SOURCES[provider]),
    CONSENT_TOOL_CSP_SOURCES[sources.consentTool],
  ];
  const unique = (pick: (part: ProviderCspSources) => readonly string[]): string[] => [
    ...new Set(parts.flatMap(pick)),
  ];
  return {
    scriptSources: unique((part) => part.scriptSources),
    frameSources: unique((part) => part.frameSources),
    imageSources: unique((part) => part.imageSources),
    connectSources: unique((part) => part.connectSources),
  };
}
