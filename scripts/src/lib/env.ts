/**
 * The only place the developer scripts read environment variables (kyp/conventions.md section 7).
 *
 * Values come from the real environment first, then from the repository's `.env` file if it exists,
 * so `pnpm storage:bootstrap` works right after `cp .env.example .env`.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

import { z } from 'zod';

const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '../../..');

/** Read `.env` (if present) and the real environment; the real environment wins. */
function readRawEnvironment(): Record<string, string | undefined> {
  const envFile = path.join(REPOSITORY_ROOT, '.env');
  const fromFile = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
  return { ...fromFile, ...process.env };
}

const GarageEnvSchema = z.object({
  GARAGE_ADMIN_URL: z.url(),
  GARAGE_ADMIN_TOKEN: z.string().min(1),
  STORAGE_ACCESS_KEY_ID: z
    .string()
    .regex(/^GK[0-9a-f]{24}$/, 'must be "GK" followed by 24 lowercase hex characters'),
  STORAGE_SECRET_ACCESS_KEY: z
    .string()
    .regex(/^[0-9a-f]{64}$/, 'must be 64 lowercase hex characters'),
  STORAGE_BUCKET_QUARANTINE: z.string().min(1).default('zappyo-quarantine'),
  STORAGE_BUCKET_GAMES: z.string().min(1).default('zappyo-games'),
  STORAGE_BUCKET_MEDIA: z.string().min(1).default('zappyo-media'),
});

export type GarageEnv = z.infer<typeof GarageEnvSchema>;

const ServicesEnvSchema = GarageEnvSchema.extend({
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  CLAMAV_HOST: z.string().min(1).default('localhost'),
  CLAMAV_PORT: z.coerce.number().int().min(1).max(65_535).default(3310),
  STORAGE_ENDPOINT: z.url(),
  STORAGE_REGION: z.string().min(1),
});

export type ServicesEnv = z.infer<typeof ServicesEnvSchema>;

/** Turn a Zod failure into one readable message that names every wrong variable. */
function parseOrExplain<T>(schema: z.ZodType<T>, raw: Record<string, string | undefined>): T {
  const result = schema.safeParse(raw);
  if (result.success) {
    return result.data;
  }
  const problems = result.error.issues.map(
    (issue) => `  ${issue.path.join('.')}: ${issue.message}`,
  );
  throw new Error(
    `Some environment variables are missing or wrong (see .env.example):\n${problems.join('\n')}`,
  );
}

const SetupEnvSchema = z.object({
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  CLAMAV_HOST: z.string().min(1).default('localhost'),
  CLAMAV_PORT: z.coerce.number().int().min(1).max(65_535).default(3310),
});

export type SetupEnv = z.infer<typeof SetupEnvSchema>;

/** Variables `pnpm run setup` reads itself (the steps it runs check their own). */
export function readSetupEnv(raw = readRawEnvironment()): SetupEnv {
  return parseOrExplain(SetupEnvSchema, raw);
}

/** Variables the Garage bootstrap needs. */
export function readGarageEnv(raw = readRawEnvironment()): GarageEnv {
  return parseOrExplain(GarageEnvSchema, raw);
}

const UploadCorsEnvSchema = z.object({
  ADMIN_ORIGIN: z.url(),
  WEB_ORIGIN: z.url(),
  STORAGE_UPLOAD_TEST_ORIGINS: z.string().optional(),
});

export type UploadCorsEnv = z.infer<typeof UploadCorsEnvSchema>;

/** The origins the quarantine bucket's CORS rule allows (`pnpm storage:bootstrap`). */
export function readUploadCorsEnv(raw = readRawEnvironment()): UploadCorsEnv {
  return parseOrExplain(UploadCorsEnvSchema, raw);
}

/**
 * Every variable, for code that hands them to a package that checks its own (`parseStorageConfig`).
 * Real environment first, then `.env`.
 */
export function readAllEnv(): Record<string, string | undefined> {
  return readRawEnvironment();
}

/** Variables the local-services smoke test needs. */
export function readServicesEnv(raw = readRawEnvironment()): ServicesEnv {
  return parseOrExplain(ServicesEnvSchema, raw);
}

/**
 * Everything the image smoke test passes on to the containers (the local `.env` and the real
 * environment), plus `DOCKER_BUILD_EXTRA_CA`: a certificate file for networks that re-sign TLS, handed to
 * `docker build` as a secret.
 */
export function readDockerSmokeEnv(raw = readRawEnvironment()): {
  values: Record<string, string>;
  extraCaFile: string | null;
} {
  const values = Object.fromEntries(
    Object.entries(raw).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  const extraCaFile = raw.DOCKER_BUILD_EXTRA_CA;
  return {
    values,
    extraCaFile: extraCaFile === undefined || extraCaFile === '' ? null : extraCaFile,
  };
}

/**
 * What the production-stack check (`pnpm prod:check`) reads: this process's own environment (handed on to
 * the test runs it starts, never the `.env` file: the check makes its own settings), the certificate for
 * `docker build` behind a network that re-signs TLS, and certificates Node already trusts beyond its own
 * list (NODE_EXTRA_CA_CERTS), which the check adds its test authority to.
 */
export function readProdCheckEnv(): {
  processEnvironment: Record<string, string>;
  extraCaFile: string | null;
  nodeExtraCaCerts: string | null;
} {
  const processEnvironment = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
  const extraCaFile = processEnvironment.DOCKER_BUILD_EXTRA_CA ?? '';
  const nodeExtraCaCerts = processEnvironment.NODE_EXTRA_CA_CERTS ?? '';
  return {
    processEnvironment,
    extraCaFile: extraCaFile === '' ? null : extraCaFile,
    nodeExtraCaCerts: nodeExtraCaCerts === '' ? null : nodeExtraCaCerts,
  };
}

/**
 * What the release stack of the end-to-end tests (`pnpm release-stack`) reads: the certificate for
 * `docker build` behind a network that re-signs TLS, the certificates Node already trusts beyond its own
 * list (kept beside the run's authority in the tests' bundle), and GitHub Actions' file of variables for the
 * next steps (`GITHUB_ENV`), which the tests' variables are added to in CI.
 */
export function readReleaseStackEnv(): {
  extraCaFile: string | null;
  nodeExtraCaCerts: string | null;
  githubEnvFile: string | null;
} {
  const { extraCaFile, nodeExtraCaCerts } = readProdCheckEnv();
  const githubEnvFile = process.env.GITHUB_ENV ?? '';
  return {
    extraCaFile,
    nodeExtraCaCerts,
    githubEnvFile: githubEnvFile === '' ? null : githubEnvFile,
  };
}
