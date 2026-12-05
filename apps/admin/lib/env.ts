/**
 * The admin panel's configuration (kyp/adminpanel/folder-structure.md: the only place that reads
 * `process.env`). Every variable is checked with Zod once. Server-only: importing it from client code fails
 * the build, so no server value can reach the browser bundle.
 */
import 'server-only';

import { z } from 'zod';

const BooleanText = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const EnvironmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** The public origin of the admin panel, for absolute links. */
  ADMIN_ORIGIN: z.url(),
  /** How the admin panel's server reaches the API over the private network (the session check). */
  API_INTERNAL_URL: z.url(),
  /** Development and tests only: the app itself forwards `/api/*` to the API (read by next.config.ts). */
  ADMIN_API_REWRITE: BooleanText,
  /** Development and tests only: opens the building-blocks gallery at `/internal/gallery`. */
  ADMIN_ENABLE_GALLERY: BooleanText,
});

export interface AdminEnv {
  readonly environment: 'development' | 'test' | 'production';
  readonly adminOrigin: string;
  readonly apiInternalUrl: string;
  readonly apiRewrite: boolean;
  readonly galleryEnabled: boolean;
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
  return {
    environment: env.NODE_ENV,
    adminOrigin: env.ADMIN_ORIGIN.replace(/\/$/, ''),
    apiInternalUrl: env.API_INTERNAL_URL.replace(/\/$/, ''),
    apiRewrite: env.ADMIN_API_REWRITE,
    galleryEnabled: env.ADMIN_ENABLE_GALLERY,
  };
}

let loaded: AdminEnv | undefined;

/** The configuration of this process, read from the real environment the first time it is needed. */
export function getEnv(): AdminEnv {
  loaded ??= parseAdminEnv(process.env);
  return loaded;
}
