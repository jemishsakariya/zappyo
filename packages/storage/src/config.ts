/**
 * Storage configuration (kyp/backend/storage.md, "Environment variables for storage"). Where files live and
 * how they are reached comes only from these variables: nothing about the storage location is written in
 * code or in the database. Each app's config module passes its environment to `parseStorageConfig`.
 */
import { z } from 'zod';

/** Our three buckets by role. Code names a role; the real bucket name comes from the environment. */
export const BUCKETS = ['quarantine', 'games', 'media'] as const;
export type BucketName = (typeof BUCKETS)[number];

export interface StorageConfig {
  readonly endpoint: string;
  /**
   * The address browsers reach storage at, used in signed URLs. The same as `endpoint` unless the apps
   * reach storage on an internal address (Docker, production).
   */
  readonly publicEndpoint: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  /** `true` for Garage and most self-hosted stores; `false` for bucket-subdomain providers. */
  readonly forcePathStyle: boolean;
  readonly buckets: Readonly<Record<BucketName, string>>;
  /** Media keys are joined to this to make their public URL. No trailing slash. */
  readonly mediaPublicBaseUrl: string;
  /** Game hosts are `{gameKey}.{gameDomain}`; may include a port locally. */
  readonly gameDomain: string;
  readonly gameDomainProtocol: 'http' | 'https';
}

const httpUrl = z.url({ protocol: /^https?$/ }).transform((value) => value.replace(/\/+$/, ''));

const BucketNameSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, 'must be a valid bucket name');

const StorageEnvSchema = z.object({
  STORAGE_ENDPOINT: httpUrl,
  STORAGE_PUBLIC_ENDPOINT: httpUrl.optional(),
  STORAGE_REGION: z.string().min(1),
  STORAGE_ACCESS_KEY_ID: z.string().min(1),
  STORAGE_SECRET_ACCESS_KEY: z.string().min(1),
  STORAGE_FORCE_PATH_STYLE: z.enum(['true', 'false']),
  STORAGE_BUCKET_QUARANTINE: BucketNameSchema.default('zappyo-quarantine'),
  STORAGE_BUCKET_GAMES: BucketNameSchema.default('zappyo-games'),
  STORAGE_BUCKET_MEDIA: BucketNameSchema.default('zappyo-media'),
  STORAGE_MEDIA_PUBLIC_BASE_URL: httpUrl,
  GAME_DOMAIN: z
    .string()
    .regex(/^[a-z0-9.-]+(:\d{1,5})?$/, 'must be a lowercase host name, with an optional port'),
  GAME_DOMAIN_PROTOCOL: z.enum(['http', 'https']),
});

/** Every variable this package reads. */
export const STORAGE_ENV_NAMES = Object.keys(StorageEnvSchema.shape);

/** An empty value counts as missing, so `STORAGE_REGION=` is caught like a missing line. */
function withoutEmpty(env: Record<string, string | undefined>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const name of STORAGE_ENV_NAMES) {
    const value = env[name];
    if (value !== undefined && value !== '') {
      result[name] = value;
    }
  }
  return result;
}

export type StorageConfigCheck =
  | { success: true; config: StorageConfig }
  | { success: false; problems: Array<{ variable: string; message: string }> };

/**
 * Check the storage variables. Problems name the variable, never its value. An app's config module
 * reports these together with its own problems.
 */
export function checkStorageConfig(env: Record<string, string | undefined>): StorageConfigCheck {
  const parsed = StorageEnvSchema.safeParse(withoutEmpty(env));
  if (!parsed.success) {
    return {
      success: false,
      problems: parsed.error.issues.map((issue) => ({
        variable: issue.path.join('.'),
        message:
          issue.path.length === 1 && issue.code === 'invalid_type' ? 'is required' : issue.message,
      })),
    };
  }
  const values = parsed.data;
  const config: StorageConfig = {
    endpoint: values.STORAGE_ENDPOINT,
    publicEndpoint: values.STORAGE_PUBLIC_ENDPOINT ?? values.STORAGE_ENDPOINT,
    region: values.STORAGE_REGION,
    accessKeyId: values.STORAGE_ACCESS_KEY_ID,
    secretAccessKey: values.STORAGE_SECRET_ACCESS_KEY,
    forcePathStyle: values.STORAGE_FORCE_PATH_STYLE === 'true',
    buckets: {
      quarantine: values.STORAGE_BUCKET_QUARANTINE,
      games: values.STORAGE_BUCKET_GAMES,
      media: values.STORAGE_BUCKET_MEDIA,
    },
    mediaPublicBaseUrl: values.STORAGE_MEDIA_PUBLIC_BASE_URL,
    gameDomain: values.GAME_DOMAIN,
    gameDomainProtocol: values.GAME_DOMAIN_PROTOCOL,
  };
  return { success: true, config };
}

/**
 * Read and check the storage variables. Throws one error naming every missing or wrong variable (never
 * its value), so a program with a bad storage setup does not start.
 */
export function parseStorageConfig(env: Record<string, string | undefined>): StorageConfig {
  const checked = checkStorageConfig(env);
  if (!checked.success) {
    const lines = checked.problems.map(({ variable, message }) => `${variable}: ${message}`);
    throw new Error(`Storage configuration is not valid:\n  ${lines.join('\n  ')}`);
  }
  return checked.config;
}
