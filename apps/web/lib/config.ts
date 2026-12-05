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
  /** Only production sets this to `true`; every other environment tells search engines `noindex`. */
  WEB_ALLOW_INDEXING: BooleanText,
  /** Turns on the component gallery at /internal/gallery. Development and browser tests only. */
  WEB_ENABLE_GALLERY: BooleanText,
  /** The same variable the API joins media keys to; its origin is allowed in the CSP `img-src`. */
  STORAGE_MEDIA_PUBLIC_BASE_URL: z.url(),
});

export interface WebConfig {
  readonly environment: 'development' | 'test' | 'production';
  readonly webOrigin: string;
  readonly apiInternalUrl: string;
  readonly revalidateSecret: string;
  readonly allowIndexing: boolean;
  readonly galleryEnabled: boolean;
  /** Scheme, host and port of the media host, e.g. `https://media.zappyo.games`. */
  readonly mediaOrigin: string;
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
    allowIndexing: env.WEB_ALLOW_INDEXING,
    galleryEnabled: env.WEB_ENABLE_GALLERY,
    mediaOrigin: new URL(env.STORAGE_MEDIA_PUBLIC_BASE_URL).origin,
  };
}

let loaded: WebConfig | undefined;

/** The config of this process, read from the real environment the first time it is needed. */
export function getConfig(): WebConfig {
  loaded ??= parseWebConfig(process.env);
  return loaded;
}
