/**
 * The website's security headers (kyp/frontend/security.md section 3). Kept free of server-only imports so
 * `next.config.ts` and `proxy.ts` can both use it. The policy is built here and only here.
 */
import type { ProviderCspSources } from '@zappyo/ad-providers';
import { CSP_REPORTING_GROUP, CSP_REPORTS_PATH } from '@zappyo/validation';

const NO_AD_SOURCES: ProviderCspSources = {
  scriptSources: [],
  frameSources: [],
  imageSources: [],
  connectSources: [],
};

/**
 * The sources the site's forms add to every page (decision 0028 section 8, FE-0034): the bot-check widget
 * and the storage upload origin. Built by `formCspSources` (`page-csp-sources.ts`).
 */
export type PageCspSources = {
  readonly scriptSources: readonly string[];
  readonly frameSources: readonly string[];
  readonly connectSources: readonly string[];
};

/** A page that adds nothing. */
export const NO_PAGE_SOURCES: PageCspSources = {
  scriptSources: [],
  frameSources: [],
  connectSources: [],
};

/**
 * The policy is enforced (P8-FE-07, decision FE-0034): browsers block what it does not allow and report it
 * to our API. Setting this back to `true` is the one-line way back to report-only, should a release break
 * on the policy: it switches the header name and drops the directive a report-only policy cannot carry.
 */
export const CONTENT_SECURITY_POLICY_REPORT_ONLY = false;

export const CONTENT_SECURITY_POLICY_HEADER = CONTENT_SECURITY_POLICY_REPORT_ONLY
  ? 'Content-Security-Policy-Report-Only'
  : 'Content-Security-Policy';

/** The header that names where the Reporting API sends the policy's reports (`report-to`). */
export const REPORTING_ENDPOINTS_HEADER = 'Reporting-Endpoints';

/**
 * Where browsers send the policy's violation reports (P8-FE-07): the API's
 * `POST /v1/security/csp-reports`, reached through the website's own `/api/*` path like every browser call.
 * Absolute, as the Reporting API requires.
 */
export function cspReportEndpointOf(webOrigin: string): string {
  return `${webOrigin}/api${CSP_REPORTS_PATH}`;
}

/** The `Reporting-Endpoints` value: the report endpoint under the policy's `report-to` group name. */
export function reportingEndpointsHeaderOf(reportEndpoint: string): string {
  return `${CSP_REPORTING_GROUP}="${reportEndpoint}"`;
}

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
  /**
   * The hosts of the enabled ad providers and consent tool (`adCspSources`, P5-FE-13): added to the
   * scripts, frames, images and connections they need. None while no such provider is on.
   */
  readonly adSources?: ProviderCspSources;
  /**
   * Google Analytics' hosts (`googleAnalyticsCspSources`, P7-FE-06): only while an admin has set a
   * measurement id. None when left out.
   */
  readonly analyticsSources?: ProviderCspSources | null;
  /** What the forms add (`formCspSources`); nothing when left out. */
  readonly pageSources?: PageCspSources;
  /**
   * The error tracker's ingest origin (`ingestOriginOf(SENTRY_DSN)`, FE-0032): added to `connect-src` only
   * while a DSN is set. None when left out.
   */
  readonly monitoringSources?: readonly string[];
  /**
   * Where violation reports go (`cspReportEndpointOf`): sets `report-uri` and `report-to`. No reports when
   * left out.
   */
  readonly reportEndpoint?: string;
  /** A report-only policy leaves out `upgrade-insecure-requests`, which browsers ignore there. */
  readonly reportOnly: boolean;
  /**
   * Whether the site is served over HTTPS (its `WEB_ORIGIN`). Only then does the policy carry
   * `upgrade-insecure-requests`: on plain-HTTP local runs and tests it would send the media, game and
   * storage requests to HTTPS addresses that do not exist there.
   */
  readonly servedOverHttps: boolean;
};

/**
 * The Content Security Policy for one HTML response.
 *
 * - Scripts: our own files and inline scripts carrying the nonce. Never `'unsafe-inline'`; `'unsafe-eval'`
 *   only in development. No `'strict-dynamic'`, so a script can never load from a host this list does not
 *   name: the hosts of an ad provider are added only while the admins have it switched on (`adSources`),
 *   Google Analytics' only while a measurement id is set (`analyticsSources`), and the bot-check widget's
 *   for the forms (`pageSources`, on every page: FE-0034).
 * - Styles: `<style>` and `<link>` need our origin or the nonce. `style` *attributes* are allowed because
 *   React renders component props such as a category hue as `style="…"`, and an attribute cannot carry a
 *   nonce; a style attribute cannot run code.
 */
export function buildContentSecurityPolicy(options: ContentSecurityPolicyOptions): string {
  const nonce = `'nonce-${options.nonce}'`;
  const ads = options.adSources ?? NO_AD_SOURCES;
  const analytics = options.analyticsSources ?? NO_AD_SOURCES;
  const page = options.pageSources ?? NO_PAGE_SOURCES;
  const scriptSources = [
    "'self'",
    nonce,
    ...ads.scriptSources,
    ...analytics.scriptSources,
    ...page.scriptSources,
  ];
  // A nonce in the list makes browsers ignore 'unsafe-inline', so development drops it for styles.
  let styleSources = ["'self'", nonce];
  if (options.development) {
    scriptSources.push("'unsafe-eval'");
    styleSources = ["'self'", "'unsafe-inline'"];
  }
  const framed = [...options.frameSources, ...ads.frameSources, ...page.frameSources];
  const frameSources = framed.length > 0 ? framed : ["'none'"];

  const directives: readonly (readonly string[])[] = [
    ['default-src', "'self'"],
    ['script-src', ...scriptSources],
    ['style-src', ...styleSources],
    ['style-src-attr', "'unsafe-inline'"],
    [
      'img-src',
      "'self'",
      'data:',
      ...options.imageSources,
      ...ads.imageSources,
      ...analytics.imageSources,
    ],
    ['font-src', "'self'"],
    [
      'connect-src',
      "'self'",
      ...ads.connectSources,
      ...analytics.connectSources,
      ...page.connectSources,
      ...(options.monitoringSources ?? []),
    ],
    ['frame-src', ...frameSources],
    ['frame-ancestors', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
    ['object-src', "'none'"],
  ];
  const enforcedOnly: readonly (readonly string[])[] =
    !options.reportOnly && options.servedOverHttps ? [['upgrade-insecure-requests']] : [];
  // `report-to` for browsers with the Reporting API, `report-uri` for the others (P8-FE-07).
  const reporting: readonly (readonly string[])[] =
    options.reportEndpoint === undefined
      ? []
      : [
          ['report-uri', options.reportEndpoint],
          ['report-to', CSP_REPORTING_GROUP],
        ];
  return [...directives, ...enforcedOnly, ...reporting]
    .map((directive) => directive.join(' '))
    .join('; ');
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
  // The policy's `frame-ancestors 'none'` refuses framing; this header does the same for browsers that
  // do not know `frame-ancestors`, and covers responses the policy is not sent with.
  { key: 'X-Frame-Options', value: 'DENY' },
  // Keeps our pages out of a process shared with the game hosts, which are the same site
  // (kyp/frontend/security.md section 2).
  { key: 'Origin-Agent-Cluster', value: '?1' },
];

/**
 * The pages a developer opens from our emails with a token in the address (decision 0028 section 8). They
 * send no `Referer` at all, so the token cannot leave with a click even before the page removes it.
 */
export const NO_REFERRER_PATHS: readonly string[] = ['/submit-game/verify', '/submit-game/status'];

/** A `next.config.ts` header rule. */
export type HeaderRule = { source: string; headers: { key: string; value: string }[] };

/**
 * The header rules of `next.config.ts`: the static headers on every response, then `no-referrer` on the
 * token pages. When two rules set the same header, Next.js sends the later one.
 */
export function staticHeaderRules(): HeaderRule[] {
  return [
    { source: '/:path*', headers: [...STATIC_SECURITY_HEADERS] },
    ...NO_REFERRER_PATHS.map((path) => ({
      source: path,
      headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
    })),
  ];
}
