/**
 * The website's configuration (kyp/frontend/conventions.md section 9). Every environment variable is read
 * here once and checked with Zod. Server-only: importing it from client code fails the build, so no
 * server value can reach the browser bundle.
 */
import 'server-only';

import { z } from 'zod';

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
   * Draws the dashed ad placeholders with their reserved size (P3-FE-14). Development and browser tests
   * only: until real ads come (Phase 5), production draws no ad slot at all.
   */
  WEB_SHOW_AD_PLACEHOLDERS: BooleanText,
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
  /** Whether ad slots draw their development placeholder; when off, no ad slot is drawn. */
  readonly adPlaceholders: boolean;
  /** How long the trusted external domains are cached, in milliseconds. */
  readonly trustedDomainsMaxAgeMs: number;
  /** Scheme, host and port of the media host, e.g. `https://media.zappyo.games`. */
  readonly mediaOrigin: string;
  /** `GAME_DOMAIN`, e.g. `play.zappyo.games` (with a port locally: `games.localhost:8080`). */
  readonly gameDomain: string;
  readonly gameDomainProtocol: 'http' | 'https';
  /** The CSP `frame-src` source that matches every game host, e.g. `https://*.play.zappyo.games`. */
  readonly gameFrameSource: string;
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
  return {
    environment: env.NODE_ENV,
    webOrigin: env.WEB_ORIGIN.replace(/\/$/, ''),
    apiInternalUrl: env.API_INTERNAL_URL.replace(/\/$/, ''),
    revalidateSecret: env.REVALIDATE_SECRET,
    apiWebsiteSecret: env.API_WEBSITE_SECRET ?? null,
    allowIndexing: env.WEB_ALLOW_INDEXING,
    galleryEnabled: env.WEB_ENABLE_GALLERY,
    adPlaceholders: env.WEB_SHOW_AD_PLACEHOLDERS,
    trustedDomainsMaxAgeMs: env.WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS * 1000,
    mediaOrigin: new URL(env.STORAGE_MEDIA_PUBLIC_BASE_URL).origin,
    gameDomain: env.GAME_DOMAIN,
    gameDomainProtocol: env.GAME_DOMAIN_PROTOCOL,
    gameFrameSource: `${env.GAME_DOMAIN_PROTOCOL}://*.${env.GAME_DOMAIN}`,
  };
}

let loaded: WebConfig | undefined;

/** The config of this process, read from the real environment the first time it is needed. */
export function getConfig(): WebConfig {
  loaded ??= parseWebConfig(process.env);
  return loaded;
}
