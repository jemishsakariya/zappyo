/**
 * The website's configuration (kyp/frontend/conventions.md section 9). Every environment variable is read
 * here once and checked with Zod. Server-only: importing it from client code fails the build, so no
 * server value can reach the browser bundle.
 */
import 'server-only';

import { checkMonitoringConfig, type MonitoringConfig } from '@zappyo/monitoring';
import { z } from 'zod';

const HttpUrl = z.url({ protocol: /^https?$/ });
const OptionalHttpUrl = z.union([z.literal(''), HttpUrl]).optional();

/**
 * Cloudflare's published always-pass site key (decision 0029): its widget answers the dummy token the API
 * accepts in `BOT_CHECK_MODE=test`. Production sets its own key.
 */
export const BOT_CHECK_TEST_SITE_KEY = '1x00000000000000000000AA';

const BooleanText = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const EnvironmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** The public origin of the website, for absolute links and metadata. */
  WEB_ORIGIN: z.url(),
  /** How the website's server reaches the API over the private network. */
  API_INTERNAL_URL: z.url(),
  /** Shared with the worker: the header `/internal/revalidate` requires. */
  REVALIDATE_SECRET: z.string().min(32, 'must be at least 32 characters'),
  /**
   * Shared with the API: sent with the server's own requests, which the API then does not count per IP
   * (backend BE-0025). Optional here; the API requires it in production.
   */
  API_WEBSITE_SECRET: z
    .string()
    .min(32, 'must be at least 32 characters')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  /** Only production sets this to `true`; every other environment tells search engines `noindex`. */
  WEB_ALLOW_INDEXING: BooleanText,
  /** Turns on the component gallery at /internal/gallery. Development and browser tests only. */
  WEB_ENABLE_GALLERY: BooleanText,
  /**
   * How long the trusted external domains (the CSP `frame-src` for external games) are used before the API
   * is asked again. Five minutes, the API's own cache time; the end-to-end tests make it short.
   */
  WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS: z.coerce.number().int().min(1).max(3600).default(300),
  /** The same variable the API joins media keys to; its origin is allowed in the CSP `img-src`. */
  STORAGE_MEDIA_PUBLIC_BASE_URL: z.url(),
  /** Games run on `{gameKey}.<GAME_DOMAIN>`; the same rule as the API and the worker (packages/storage). */
  GAME_DOMAIN: z
    .string()
    .regex(/^[a-z0-9.-]+(:\d{1,5})?$/, 'must be a lowercase host name, with an optional port'),
  GAME_DOMAIN_PROTOCOL: z.enum(['http', 'https']),
  /**
   * Where browsers send upload parts (decision 0028 section 8): its origin is allowed in `connect-src` on
   * every page (FE-0034). Empty or unset: `STORAGE_PUBLIC_ENDPOINT`, else `STORAGE_ENDPOINT`, the same rule
   * as the admin panel, so one value serves both.
   */
  STORAGE_UPLOAD_ORIGIN: OptionalHttpUrl,
  STORAGE_PUBLIC_ENDPOINT: OptionalHttpUrl,
  STORAGE_ENDPOINT: OptionalHttpUrl,
  /** The public bot-check (Turnstile) site key for the widget on public forms (decision 0029). */
  BOT_CHECK_SITE_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/, 'must be a Turnstile site key')
    .default(BOT_CHECK_TEST_SITE_KEY),
  /**
   * Automated browsers (`navigator.webdriver`) send no analytics events unless this is `true` (decision 0030
   * section 6): only the Playwright website servers set it, to check the events end to end.
   */
  ANALYTICS_COUNT_AUTOMATED_BROWSERS: BooleanText,
});

export interface WebConfig {
  readonly environment: 'development' | 'test' | 'production';
  readonly webOrigin: string;
  readonly apiInternalUrl: string;
  readonly revalidateSecret: string;
  /** Sent as `X-Website-Secret` with the server's API requests; `null` sends nothing. */
  readonly apiWebsiteSecret: string | null;
  readonly allowIndexing: boolean;
  readonly galleryEnabled: boolean;
  /** How long the trusted external domains are cached, in milliseconds. */
  readonly trustedDomainsMaxAgeMs: number;
  /** Scheme, host and port of the media host, e.g. `https://media.zappyo.games`. */
  readonly mediaOrigin: string;
  /** `GAME_DOMAIN`, e.g. `play.zappyo.games` (with a port locally: `games.localhost:8080`). */
  readonly gameDomain: string;
  readonly gameDomainProtocol: 'http' | 'https';
  /** The CSP `frame-src` source that matches every game host, e.g. `https://*.play.zappyo.games`. */
  readonly gameFrameSource: string;
  /** Scheme, host and port browsers send upload parts to, e.g. `https://upload.zappyo.games`. */
  readonly storageUploadOrigin: string;
  /** The bot-check widget's public site key. */
  readonly botCheckSiteKey: string;
  /** Whether automated browsers send analytics events (tests only; decision 0030 section 6). */
  readonly analyticsCountsAutomatedBrowsers: boolean;
  /** The error tracker (`SENTRY_*`, FE-0032); `dsn: null` sends nothing, from the server or the browser. */
  readonly monitoring: MonitoringConfig;
}

export class WebConfigError extends Error {
  constructor(problems: readonly string[]) {
    super(
      `Invalid environment variables for the website (see .env.example):\n${problems.join('\n')}`,
    );
    this.name = 'WebConfigError';
  }
}

/** Check plain environment values and build the config. Throws `WebConfigError` naming every bad variable. */
export function parseWebConfig(environment: Record<string, string | undefined>): WebConfig {
  const result = EnvironmentSchema.safeParse(environment);
  if (!result.success) {
    throw new WebConfigError(
      result.error.issues.map((issue) => `- ${issue.path.join('.')}: ${issue.message}`),
    );
  }
  const env = result.data;
  const monitoring = checkMonitoringConfig(environment, env.NODE_ENV);
  if (!monitoring.success) {
    throw new WebConfigError(
      monitoring.problems.map((problem) => `- ${problem.variable}: ${problem.message}`),
    );
  }
  const uploadAddress = [
    env.STORAGE_UPLOAD_ORIGIN,
    env.STORAGE_PUBLIC_ENDPOINT,
    env.STORAGE_ENDPOINT,
  ].find((value) => value !== undefined && value !== '');
  if (uploadAddress === undefined) {
    throw new WebConfigError([
      '- STORAGE_UPLOAD_ORIGIN: required (or STORAGE_PUBLIC_ENDPOINT or STORAGE_ENDPOINT)',
    ]);
  }
  return {
    environment: env.NODE_ENV,
    webOrigin: env.WEB_ORIGIN.replace(/\/$/, ''),
    apiInternalUrl: env.API_INTERNAL_URL.replace(/\/$/, ''),
    revalidateSecret: env.REVALIDATE_SECRET,
    apiWebsiteSecret: env.API_WEBSITE_SECRET ?? null,
    allowIndexing: env.WEB_ALLOW_INDEXING,
    galleryEnabled: env.WEB_ENABLE_GALLERY,
    trustedDomainsMaxAgeMs: env.WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS * 1000,
    mediaOrigin: new URL(env.STORAGE_MEDIA_PUBLIC_BASE_URL).origin,
    gameDomain: env.GAME_DOMAIN,
    gameDomainProtocol: env.GAME_DOMAIN_PROTOCOL,
    gameFrameSource: `${env.GAME_DOMAIN_PROTOCOL}://*.${env.GAME_DOMAIN}`,
    storageUploadOrigin: new URL(uploadAddress).origin,
    botCheckSiteKey: env.BOT_CHECK_SITE_KEY,
    analyticsCountsAutomatedBrowsers: env.ANALYTICS_COUNT_AUTOMATED_BROWSERS,
    monitoring: monitoring.config,
  };
}

let loaded: WebConfig | undefined;

/** The config of this process, read from the real environment the first time it is needed. */
export function getConfig(): WebConfig {
  loaded ??= parseWebConfig(process.env);
  return loaded;
}
