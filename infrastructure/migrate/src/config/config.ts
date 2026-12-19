/**
 * The migrate image's settings: every environment variable it reads, checked once with Zod (kyp/conventions.md
 * section 7). Nothing else in this package reads `process.env`.
 *
 * `setup` (the default) needs the database, the app role's password, Garage's admin API and the storage keys
 * of the two apps and the backup container; `first-admin`
 * needs only the database, the admin panel's origin and the admin's email; `status` only the database.
 */
import { checkStorageConfig, type StorageConfig } from '@zappyo/storage';
import { z } from 'zod';

/** A Garage key id is "GK" followed by 24 hex characters; the secret is 64 hex characters. */
const GarageKeyId = z.string().regex(/^GK[0-9a-f]{24}$/, 'must be "GK" and 24 hex characters');
const GarageKeySecret = z.string().regex(/^[0-9a-f]{64}$/, 'must be 64 hex characters');

const origin = z.url({ protocol: /^https?$/ }).refine((value) => new URL(value).origin === value, {
  message: 'must be an origin such as https://admin.zappyo.games (no path, no trailing slash)',
});

const DatabaseUrl = z
  .string()
  .regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// connection URL');

/**
 * The password of the app role (`zappyo_app`, BE-0044). docker-compose.prod.yml writes it into the API's and
 * the worker's DATABASE_URL as it is, so only characters a URL carries unescaped.
 */
const AppDatabasePassword = z
  .string()
  .regex(
    /^[A-Za-z0-9._~-]{24,}$/,
    'must be at least 24 characters from A-Z, a-z, 0-9 and . _ ~ - (openssl rand -hex 32)',
  );

const SetupEnvSchema = z.object({
  DATABASE_URL: DatabaseUrl,
  POSTGRES_APP_PASSWORD: AppDatabasePassword,
  GARAGE_ADMIN_URL: z.url(),
  GARAGE_ADMIN_TOKEN: z.string().min(32, 'must be at least 32 characters'),
  STORAGE_API_ACCESS_KEY_ID: GarageKeyId,
  STORAGE_API_SECRET_ACCESS_KEY: GarageKeySecret,
  STORAGE_WORKER_ACCESS_KEY_ID: GarageKeyId,
  STORAGE_WORKER_SECRET_ACCESS_KEY: GarageKeySecret,
  STORAGE_BACKUP_ACCESS_KEY_ID: GarageKeyId,
  STORAGE_BACKUP_SECRET_ACCESS_KEY: GarageKeySecret,
  WEB_ORIGIN: origin,
  ADMIN_ORIGIN: origin,
});

const DatabaseEnvSchema = z.object({ DATABASE_URL: DatabaseUrl });

const FirstAdminEnvSchema = z.object({
  DATABASE_URL: DatabaseUrl,
  ADMIN_ORIGIN: origin,
  SEED_ADMIN_EMAIL: z.email(),
});

/** One Garage access key of an app, or of the backup container (decision 0033). */
export interface AppStorageKey {
  readonly name: 'api' | 'worker' | 'backup';
  readonly id: string;
  readonly secret: string;
}

/** What `setup` needs. */
export interface SetupConfig {
  /** The owner's connection: migrations, reference data and the app role's setup. */
  readonly databaseUrl: string;
  /** The password the app role (`zappyo_app`) gets; the API and the worker sign in with it. */
  readonly appDatabasePassword: string;
  readonly garageAdmin: { readonly url: string; readonly token: string };
  readonly appKeys: readonly AppStorageKey[];
  /** The browser origins the quarantine bucket accepts uploads from. */
  readonly uploadOrigins: { readonly webOrigin: string; readonly adminOrigin: string };
  /** Endpoint, region and bucket names; its own access key is replaced by the setup's temporary one. */
  readonly storage: StorageConfig;
}

/** What `first-admin` needs. */
export interface FirstAdminConfig {
  readonly databaseUrl: string;
  readonly adminOrigin: string;
  readonly email: string;
}

/** Thrown when variables are missing or wrong; the message names each one, never its value. */
export class MigrateConfigError extends Error {
  constructor(problems: ReadonlyArray<{ variable: string; message: string }>) {
    super(
      `Invalid environment variables (see infrastructure/production/production.env.example):\n${problems
        .map((problem) => `  ${problem.variable}: ${problem.message}`)
        .join('\n')}`,
    );
    this.name = 'MigrateConfigError';
  }
}

function problemsOf(error: z.ZodError): Array<{ variable: string; message: string }> {
  return error.issues.map((issue) => ({ variable: issue.path.join('.'), message: issue.message }));
}

/**
 * The storage settings the setup talks to Garage with. The apps' keys are not used: the CORS rule is
 * written with a temporary owner key, so a placeholder satisfies the shared parser until then.
 */
function storageSettingsOf(
  environment: Record<string, string | undefined>,
): ReturnType<typeof checkStorageConfig> {
  return checkStorageConfig({
    ...environment,
    STORAGE_ACCESS_KEY_ID: 'replaced-by-the-temporary-key',
    STORAGE_SECRET_ACCESS_KEY: 'replaced-by-the-temporary-key',
  });
}

/**
 * The password in a connection URL as written; empty when the URL cannot be read. Not decoded: the app
 * password holds only characters a URL leaves alone, so it can only equal an owner password written the same.
 */
function ownerPasswordOf(databaseUrl: string): string {
  if (!URL.canParse(databaseUrl)) {
    return '';
  }
  return new URL(databaseUrl).password;
}

/** Check the variables `setup` needs. */
export function parseSetupConfig(environment: Record<string, string | undefined>): SetupConfig {
  const result = SetupEnvSchema.safeParse(environment);
  const storage = storageSettingsOf(environment);
  if (!result.success || !storage.success) {
    throw new MigrateConfigError([
      ...(result.success ? [] : problemsOf(result.error)),
      ...(storage.success ? [] : storage.problems),
    ]);
  }
  const env = result.data;
  if (env.POSTGRES_APP_PASSWORD === ownerPasswordOf(env.DATABASE_URL)) {
    throw new MigrateConfigError([
      { variable: 'POSTGRES_APP_PASSWORD', message: 'must differ from POSTGRES_PASSWORD' },
    ]);
  }
  return {
    databaseUrl: env.DATABASE_URL,
    appDatabasePassword: env.POSTGRES_APP_PASSWORD,
    garageAdmin: { url: env.GARAGE_ADMIN_URL, token: env.GARAGE_ADMIN_TOKEN },
    appKeys: [
      {
        name: 'api',
        id: env.STORAGE_API_ACCESS_KEY_ID,
        secret: env.STORAGE_API_SECRET_ACCESS_KEY,
      },
      {
        name: 'worker',
        id: env.STORAGE_WORKER_ACCESS_KEY_ID,
        secret: env.STORAGE_WORKER_SECRET_ACCESS_KEY,
      },
      {
        name: 'backup',
        id: env.STORAGE_BACKUP_ACCESS_KEY_ID,
        secret: env.STORAGE_BACKUP_SECRET_ACCESS_KEY,
      },
    ],
    uploadOrigins: { webOrigin: env.WEB_ORIGIN, adminOrigin: env.ADMIN_ORIGIN },
    storage: storage.config,
  };
}

/** Check the one variable `status` needs. */
export function parseDatabaseConfig(environment: Record<string, string | undefined>): {
  databaseUrl: string;
} {
  const result = DatabaseEnvSchema.safeParse(environment);
  if (!result.success) {
    throw new MigrateConfigError(problemsOf(result.error));
  }
  return { databaseUrl: result.data.DATABASE_URL };
}

/** Check the variables `first-admin` needs. */
export function parseFirstAdminConfig(
  environment: Record<string, string | undefined>,
): FirstAdminConfig {
  const result = FirstAdminEnvSchema.safeParse(environment);
  if (!result.success) {
    throw new MigrateConfigError(problemsOf(result.error));
  }
  return {
    databaseUrl: result.data.DATABASE_URL,
    adminOrigin: result.data.ADMIN_ORIGIN,
    email: result.data.SEED_ADMIN_EMAIL,
  };
}

/** The real process environment. Only main.ts calls it. */
export function readEnvironment(): Record<string, string | undefined> {
  return { ...process.env };
}
