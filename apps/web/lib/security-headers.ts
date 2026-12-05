/**
 * The website's security headers (kyp/frontend/security.md section 3). Kept free of server-only imports so
 * `next.config.ts` and `proxy.ts` can both use it. The policy is built here and only here.
 */

/**
 * Report-only until the site is ready to enforce it (kyp/frontend/security.md: it must enforce before
 * launch). Browsers report violations in the console without blocking anything. Flipping this one value
 * switches the header name and adds the directives a report-only policy cannot carry.
 */
export const CONTENT_SECURITY_POLICY_REPORT_ONLY = true;

export const CONTENT_SECURITY_POLICY_HEADER = CONTENT_SECURITY_POLICY_REPORT_ONLY
  ? 'Content-Security-Policy-Report-Only'
  : 'Content-Security-Policy';

/** The request header the proxy uses to hand the nonce to the page render. */
export const NONCE_HEADER = 'x-nonce';

export type ContentSecurityPolicyOptions = {
  /** The per-request nonce, without the `'nonce-…'` wrapping. */
  readonly nonce: string;
  /**
   * Development only: React needs `eval` there to rebuild server error stacks, and the Next.js dev tools
   * inject `<style>` elements that carry no nonce.
   */
  readonly development: boolean;
  /** Origins images may load from besides our own: the media host. */
  readonly imageSources: readonly string[];
  /** Origins that may be framed: the game domain and allowed external game hosts. Empty means none. */
  readonly frameSources: readonly string[];
  /** A report-only policy leaves out `upgrade-insecure-requests`, which browsers ignore there. */
  readonly reportOnly: boolean;
};

/**
 * The Content Security Policy for one HTML response.
 *
 * - Scripts: our own files and inline scripts carrying the nonce. Never `'unsafe-inline'`; `'unsafe-eval'`
 *   only in development. No `'strict-dynamic'`, so a script can never load from a host this list does not
 *   name (provider hosts are added by their adapters in Phase 5).
 * - Styles: `<style>` and `<link>` need our origin or the nonce. `style` *attributes* are allowed because
 *   React renders component props such as a category hue as `style="…"`, and an attribute cannot carry a
 *   nonce; a style attribute cannot run code.
 */
export function buildContentSecurityPolicy(options: ContentSecurityPolicyOptions): string {
  const nonce = `'nonce-${options.nonce}'`;
  const scriptSources = ["'self'", nonce];
  // A nonce in the list makes browsers ignore 'unsafe-inline', so development drops it for styles.
  let styleSources = ["'self'", nonce];
  if (options.development) {
    scriptSources.push("'unsafe-eval'");
    styleSources = ["'self'", "'unsafe-inline'"];
  }
  const frameSources = options.frameSources.length > 0 ? options.frameSources : ["'none'"];

  const directives: readonly (readonly string[])[] = [
    ['default-src', "'self'"],
    ['script-src', ...scriptSources],
    ['style-src', ...styleSources],
    ['style-src-attr', "'unsafe-inline'"],
    ['img-src', "'self'", 'data:', ...options.imageSources],
    ['font-src', "'self'"],
    ['connect-src', "'self'"],
    ['frame-src', ...frameSources],
    ['frame-ancestors', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
    ['object-src', "'none'"],
  ];
  const enforcedOnly: readonly (readonly string[])[] = options.reportOnly
    ? []
    : [['upgrade-insecure-requests']];
  return [...directives, ...enforcedOnly].map((directive) => directive.join(' ')).join('; ');
}

/** A fresh, unguessable nonce: 128 random bits in base64. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Buffer.from(bytes).toString('base64');
}

/**
 * Features the website and its games never use. Features a game may be granted through its iframe's
 * `allow` list (fullscreen, gamepad, autoplay, motion sensors, camera, microphone, clipboard) are left at
 * the browser default: listing them here would stop the iframe from ever receiving them
 * (kyp/frontend/game-player.md section 6).
 */
// `browsing-topics` is not listed: Chromium dropped the Topics API and reports the name as an error.
const DISABLED_FEATURES = [
  'display-capture',
  'geolocation',
  'hid',
  'idle-detection',
  'midi',
  'payment',
  'serial',
  'usb',
] as const;

/** Headers that are the same on every response, set from `next.config.ts`. */
export const STATIC_SECURITY_HEADERS: readonly { key: string; value: string }[] = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: DISABLED_FEATURES.map((feature) => `${feature}=()`).join(', '),
  },
  // `frame-ancestors` has no effect in a report-only policy, so this is what refuses framing for now.
  { key: 'X-Frame-Options', value: 'DENY' },
  // Keeps our pages out of a process shared with the game hosts, which are the same site
  // (kyp/frontend/security.md section 2).
  { key: 'Origin-Agent-Cluster', value: '?1' },
];
