/**
 * The admin panel's security headers (kyp/adminpanel/security.md sections 3 and 4). Kept free of
 * server-only imports so `next.config.ts` and `proxy.ts` can both use it. The policy is built here and
 * only here. Unlike the website's, this policy is enforced from the start: the panel loads nothing from
 * third parties.
 */

export const CONTENT_SECURITY_POLICY_HEADER = 'Content-Security-Policy';

/** The request header the proxy uses to hand the nonce to the page render. */
export const NONCE_HEADER = 'x-nonce';

/** Every admin response tells search engines to stay away (security.md section 3). */
export const ROBOTS_HEADER_VALUE = 'noindex, nofollow, noarchive';

export type ContentSecurityPolicyOptions = {
  /** The per-request nonce, without the `'nonce-…'` wrapping. */
  readonly nonce: string;
  /**
   * Development only: React needs `eval` there to rebuild server error stacks, and the Next.js dev tools
   * inject `<style>` elements that carry no nonce.
   */
  readonly development: boolean;
  /** True when the panel is served over HTTPS: browsers then upgrade any stray `http:` request. */
  readonly secureOrigin: boolean;
  /** The storage origin browsers send upload parts to, with signed URLs (decision AD-0005). */
  readonly storageUploadOrigin: string;
  /** The origin processed media is served from. */
  readonly mediaOrigin: string;
  /**
   * The sources this page may frame: the game hosts on the build preview route, nothing anywhere else
   * (security.md section 8). Empty or missing gives `frame-src 'none'`.
   */
  readonly frameSources?: readonly string[];
  /** The error tracker's ingest origin, only while `SENTRY_DSN` is set (P8-PL-08). None when left out. */
  readonly monitoringSources?: readonly string[];
};

/**
 * The Content Security Policy for one HTML response.
 *
 * - Scripts: our own files and inline scripts carrying the nonce; `'unsafe-eval'` only in development.
 * - Styles: `<style>` and `<link>` need our origin or the nonce. `style` *attributes* are allowed because
 *   React and Radix set positions and sizes as `style="…"`, which cannot carry a nonce and cannot run code.
 * - Images: our origin, `data:` and `blob:` (the preview of a file before it is uploaded), and the media
 *   host. Requests: our origin and the storage upload host, which only accepts signed `PUT`s, and the error
 *   tracker's ingest host while a DSN is set.
 * - Frames: none, except the game hosts on the build preview route (`frameSources`).
 */
export function buildContentSecurityPolicy(options: ContentSecurityPolicyOptions): string {
  const nonce = `'nonce-${options.nonce}'`;
  const frameSources = options.frameSources ?? [];
  const scriptSources = ["'self'", nonce];
  // A nonce in the list makes browsers ignore 'unsafe-inline', so development drops it for styles.
  let styleSources = ["'self'", nonce];
  if (options.development) {
    scriptSources.push("'unsafe-eval'");
    styleSources = ["'self'", "'unsafe-inline'"];
  }

  const directives: readonly (readonly string[])[] = [
    ['default-src', "'self'"],
    ['script-src', ...scriptSources],
    ['style-src', ...styleSources],
    ['style-src-attr', "'unsafe-inline'"],
    ['img-src', "'self'", 'data:', 'blob:', options.mediaOrigin],
    ['font-src', "'self'"],
    ['connect-src', "'self'", options.storageUploadOrigin, ...(options.monitoringSources ?? [])],
    ['frame-src', ...(frameSources.length === 0 ? ["'none'"] : frameSources)],
    ['frame-ancestors', "'none'"],
    ['base-uri', "'none'"],
    ['form-action', "'self'"],
    ['object-src', "'none'"],
    ...(options.secureOrigin ? [['upgrade-insecure-requests']] : []),
  ];
  return directives.map((directive) => directive.join(' ')).join('; ');
}

/** A fresh, unguessable nonce: 128 random bits in base64. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Buffer.from(bytes).toString('base64');
}

/**
 * Features the panel never uses. Features a previewed game may be granted through its iframe's `allow`
 * list (fullscreen, gamepad, autoplay, motion sensors, camera, microphone, clipboard) are left at the
 * browser default, as on the website, so the Phase 2 preview can grant them.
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

export const STRICT_TRANSPORT_SECURITY_HEADER = 'Strict-Transport-Security';

/**
 * HSTS for the panel's origin, or `null` over plain HTTP, where browsers ignore it. Set per request in
 * `proxy.ts` from `ADMIN_ORIGIN`, so one Docker image serves every environment: `next.config.ts` headers
 * are fixed when the image is built.
 */
export function strictTransportSecurityFor(origin: string): string | null {
  return isSecureOrigin(origin) ? 'max-age=31536000; includeSubDomains' : null;
}

/** Headers that are the same on every response and in every environment, set from `next.config.ts`. */
export function staticSecurityHeaders(): { key: string; value: string }[] {
  return [
    { key: 'X-Robots-Tag', value: ROBOTS_HEADER_VALUE },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value: DISABLED_FEATURES.map((feature) => `${feature}=()`).join(', '),
    },
    // For browsers that do not know `frame-ancestors`.
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Origin-Agent-Cluster', value: '?1' },
  ];
}

/** True for an `https:` origin. */
export function isSecureOrigin(origin: string | undefined): boolean {
  return origin?.startsWith('https://') === true;
}
