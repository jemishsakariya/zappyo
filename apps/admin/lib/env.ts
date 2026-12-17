/**
 * The admin panel's configuration (kyp/adminpanel/folder-structure.md: the only place that reads
 * `process.env`). Every variable is checked with Zod once. Server-only: importing it from client code fails
 * the build, so no server value can reach the browser bundle.
 */
import 'server-only';

import { checkMonitoringConfig, type MonitoringConfig } from '@zappyo/monitoring';
import { z } from 'zod';

const BooleanText = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const HttpUrl = z.url({ protocol: /^https?$/ });

const EnvironmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** The public origin of the admin panel, for absolute links. */
  ADMIN_ORIGIN: z.url(),
  /** The public origin of the website: "View on site" links to a published game there. */
  WEB_ORIGIN: HttpUrl,
  /** How the admin panel's server reaches the API over the private network (the session check). */
  API_INTERNAL_URL: z.url(),
  /** Development and tests only: the app itself forwards `/api/*` to the API (read by next.config.ts). */
  ADMIN_API_REWRITE: BooleanText,
  /** Development and tests only: opens the building-blocks gallery at `/internal/gallery`. */
  ADMIN_ENABLE_GALLERY: BooleanText,
  /**
   * Where browsers send upload parts: `STORAGE_PUBLIC_ENDPOINT`, or `STORAGE_ENDPOINT` when that is empty,
   * the same rule as the API's signed URLs (packages/storage). Only the origins are used, for the CSP.
   */
  STORAGE_ENDPOINT: HttpUrl,
  STORAGE_PUBLIC_ENDPOINT: z.union([z.literal(''), HttpUrl]).optional(),
  /** Where processed media is served from (`img-src`). */
  STORAGE_MEDIA_PUBLIC_BASE_URL: HttpUrl,
  /**
   * Games run on `{gameKey}.<GAME_DOMAIN>` and previews on `preview-{gameKey}.<GAME_DOMAIN>`; the same rule
   * as the API and the website (packages/storage). The preview's frame (`frame-src` on its route only).
   */
  GAME_DOMAIN: z
    .string()
    .regex(/^[a-z0-9.-]+(:\d{1,5})?$/, 'must be a lowercase host name, with an optional port'),
  GAME_DOMAIN_PROTOCOL: z.enum(['http', 'https']),
});

export interface AdminEnv {
  readonly environment: 'development' | 'test' | 'production';
  readonly adminOrigin: string;
  /** The website's origin, without a trailing slash. */
  readonly webOrigin: string;
  readonly apiInternalUrl: string;
  readonly apiRewrite: boolean;
  readonly galleryEnabled: boolean;
  /** The origin browsers send upload parts to (`connect-src`). */
  readonly storageUploadOrigin: string;
  /** The origin processed images are served from (`img-src`). */
  readonly mediaOrigin: string;
  /** The media base address, without a trailing slash: rich-text images must be under `{mediaBaseUrl}/media/`. */
  readonly mediaBaseUrl: string;
  /** `GAME_DOMAIN`, e.g. `play.zappyo.games` (with a port locally: `games.localhost:8080`). */
  readonly gameDomain: string;
  readonly gameDomainProtocol: 'http' | 'https';
  /** The CSP `frame-src` source that matches every game host, e.g. `https://*.play.zappyo.games`. */
  readonly gameFrameSource: string;
  /** The error tracker (`SENTRY_*`, P8-PL-08); `dsn: null` sends nothing, from the server or the browser. */
  readonly monitoring: MonitoringConfig;
}

export class AdminEnvError extends Error {
  constructor(problems: readonly string[]) {
    super(
      `Invalid environment variables for the admin panel (see .env.example):\n${problems.join('\n')}`,
    );
    this.name = 'AdminEnvError';
  }
}

/** Check plain environment values. Throws `AdminEnvError` naming every bad variable (never its value). */
export function parseAdminEnv(environment: Record<string, string | undefined>): AdminEnv {
  const result = EnvironmentSchema.safeParse(environment);
  if (!result.success) {
    throw new AdminEnvError(
      result.error.issues.map((issue) => `- ${issue.path.join('.')}: ${issue.message}`),
    );
  }
  const env = result.data;
  const monitoring = checkMonitoringConfig(environment, env.NODE_ENV);
  if (!monitoring.success) {
    throw new AdminEnvError(
      monitoring.problems.map((problem) => `- ${problem.variable}: ${problem.message}`),
    );
  }
  return {
    environment: env.NODE_ENV,
    adminOrigin: env.ADMIN_ORIGIN.replace(/\/$/, ''),
    webOrigin: new URL(env.WEB_ORIGIN).origin,
    apiInternalUrl: env.API_INTERNAL_URL.replace(/\/$/, ''),
    apiRewrite: env.ADMIN_API_REWRITE,
    galleryEnabled: env.ADMIN_ENABLE_GALLERY,
    storageUploadOrigin: new URL(
      env.STORAGE_PUBLIC_ENDPOINT === undefined || env.STORAGE_PUBLIC_ENDPOINT === ''
        ? env.STORAGE_ENDPOINT
        : env.STORAGE_PUBLIC_ENDPOINT,
    ).origin,
    mediaOrigin: new URL(env.STORAGE_MEDIA_PUBLIC_BASE_URL).origin,
    mediaBaseUrl: env.STORAGE_MEDIA_PUBLIC_BASE_URL.replace(/\/+$/, ''),
    gameDomain: env.GAME_DOMAIN,
    gameDomainProtocol: env.GAME_DOMAIN_PROTOCOL,
    gameFrameSource: `${env.GAME_DOMAIN_PROTOCOL}://*.${env.GAME_DOMAIN}`,
    monitoring: monitoring.config,
  };
}

let loaded: AdminEnv | undefined;

/** The configuration of this process, read from the real environment the first time it is needed. */
export function getEnv(): AdminEnv {
  loaded ??= parseAdminEnv(process.env);
  return loaded;
}
