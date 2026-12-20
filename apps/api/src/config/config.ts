/**
 * The API's configuration: every environment variable is read here once, checked with Zod and turned into
 * one frozen, typed object (kyp/backend/conventions.md section 6). No other file reads `process.env`.
 *
 * `loadConfig()` is called by main.ts. Tests build a config with `parseConfig()` from plain values.
 */
import { isIP } from 'node:net';

import { checkMonitoringConfig, type MonitoringConfig } from '@zappyo/monitoring';
import { checkStorageConfig, type StorageConfig } from '@zappyo/storage';
import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
/** `turnstile` asks Cloudflare; `test` never does and accepts only the dummy token (decision 0029). */
const BOT_CHECK_MODES = ['turnstile', 'test'] as const;
/** `allow`: test servers only, lifts the headless-browser analytics rule (decision 0030 section 6). */
const ANALYTICS_TEST_TRAFFIC_VALUES = ['allow'] as const;

/** "a, b ,c" → ["a", "b", "c"]; an empty value gives an empty list. */
const commaSeparatedList = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0),
  );

/** One IP address or one network in CIDR form, for example `10.0.0.0/8`. */
function isAddressOrNetwork(entry: string): boolean {
  const [address = '', prefix] = entry.split('/');
  const version = isIP(address);
  if (version === 0) {
    return false;
  }
  if (prefix === undefined) {
    return true;
  }
  const bits = Number(prefix);
  return Number.isInteger(bits) && bits >= 0 && bits <= (version === 4 ? 32 : 128);
}

/** 32 bytes written as 64 hex characters. Make one with `openssl rand -hex 32`. */
const encryptionKeyHex = z
  .string({ error: 'is required' })
  .regex(/^[0-9a-f]{64}$/i, 'must be 64 hex characters (32 bytes): openssl rand -hex 32');

/** "2:<64 hex>, 1:<64 hex>" → older keys kept only to decrypt during a rotation. */
const previousEncryptionKeys = commaSeparatedList.transform((entries, context) =>
  entries.flatMap((entry) => {
    const match = /^(\d+):([0-9a-f]{64})$/i.exec(entry);
    if (match?.[1] === undefined || match[2] === undefined) {
      context.addIssue({
        code: 'custom',
        message: 'each entry must be <version>:<64 hex characters>',
      });
      return [];
    }
    return [{ version: Number(match[1]), keyHex: match[2] }];
  }),
);

/** `https://admin.zappyo.games` — scheme, host and optional port; no path. */
const origin = z.string({ error: 'is required' }).refine((value) => {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
  } catch {
    return false;
  }
}, 'must be an origin such as https://admin.zappyo.games (no path, no trailing slash)');

const EnvironmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  API_HOST: z.string().min(1).default('0.0.0.0'),
  API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  API_TRUSTED_PROXIES: commaSeparatedList.refine((entries) => entries.every(isAddressOrNetwork), {
    message: 'must be a comma-separated list of IP addresses or CIDR networks',
  }),
  DATABASE_URL: z
    .string({ error: 'is required' })
    .regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// connection URL'),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  REDIS_URL: z
    .string({ error: 'is required' })
    .regex(/^rediss?:\/\//, 'must be a redis:// or rediss:// URL'),
  WEB_ORIGIN: origin,
  ADMIN_ORIGIN: origin,
  API_INTERNAL_SECRET: z.string({ error: 'is required' }).min(32, 'must be at least 32 characters'),
  API_WEBSITE_SECRET: z
    .string()
    .min(32, 'must be at least 32 characters')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  ENCRYPTION_KEY: encryptionKeyHex,
  ENCRYPTION_KEY_VERSION: z.coerce.number().int().min(1).default(1),
  ENCRYPTION_KEYS_PREVIOUS: previousEncryptionKeys,
  HASH_KEY: encryptionKeyHex,
  BOT_CHECK_MODE: z.enum(BOT_CHECK_MODES).default('turnstile'),
  BOT_CHECK_SECRET_KEY: z
    .string()
    .min(1)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  GAME_KEY_PREFIX: z
    .string()
    .regex(/^[a-z]$/, 'must be one lowercase letter')
    .default('g'),
  ANALYTICS_TEST_TRAFFIC: z
    .enum(ANALYTICS_TEST_TRAFFIC_VALUES)
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export type LogLevel = (typeof LOG_LEVELS)[number];

/**
 * How public forms are checked for bots (decision 0029): Cloudflare Turnstile with the secret key, or the
 * test mode, which never calls Cloudflare and is refused in production.
 */
export type BotCheckConfig =
  { readonly mode: 'turnstile'; readonly secretKey: string } | { readonly mode: 'test' };

export interface Config {
  readonly environment: 'development' | 'test' | 'production';
  readonly isProduction: boolean;
  readonly log: { readonly level: LogLevel };
  readonly server: {
    readonly host: string;
    readonly port: number;
    /** Proxies whose `X-Request-Id` and `X-Forwarded-For` headers we believe. Empty: believe none. */
    readonly trustedProxies: readonly string[];
  };
  /** Swagger UI and the OpenAPI JSON. Never served in production (kyp/backend/security.md section 7). */
  readonly docs: { readonly enabled: boolean };
  readonly database: { readonly url: string; readonly poolMax: number };
  readonly redis: { readonly url: string };
  /** The two sites browsers use. State-changing requests must come from one of them (CSRF). */
  readonly sites: { readonly webOrigin: string; readonly adminOrigin: string };
  /**
   * Session cookies: `Secure` with the `__Host-` prefix when the site is served over https; plain
   * names over http, which only local development uses (kyp/backend/auth-and-permissions.md section 4).
   */
  readonly cookies: { readonly adminSecure: boolean; readonly webSecure: boolean };
  /** The secret the reverse proxy sends with its checks (`/internal/*`, infrastructure/proxy/README.md). */
  readonly internal: { readonly secret: string };
  /**
   * The secret the website's server sends with its own requests (`X-Website-Secret`): they are not
   * counted per IP, since every page render comes from the website's one address (BE-0025). `null`: no
   * request is exempt (development and tests without it).
   */
  readonly website: { readonly secret: string | null };
  /** Keys for secrets stored in the database (kyp/backend/security.md section 5), as hex. */
  readonly encryption: {
    readonly current: { readonly version: number; readonly keyHex: string };
    readonly previous: ReadonlyArray<{ readonly version: number; readonly keyHex: string }>;
  };
  /**
   * The key of the stored hashes: IP addresses, anonymous voters, rate-limit subjects (`HASH_KEY`, decision
   * 0031 section 3). Never rotated, unlike `ENCRYPTION_KEY`.
   */
  readonly hashing: { readonly keyHex: string };
  /** Where files live and how their public URLs are made (kyp/backend/storage.md), from `STORAGE_*`. */
  readonly storage: StorageConfig;
  /**
   * The first letter of new game keys (`GAME_KEY_PREFIX`, default `g`). Game hosts are `{gameKey}.zappyo.games`
   * for production and staging alike, so staging uses another letter (`s`) and Cloudflare sends its hosts to
   * the staging stack by that letter (decision 0039).
   */
  readonly games: { readonly keyPrefix: string };
  /** The bot check of public forms (`BOT_CHECK_*`, decision 0029). */
  readonly botCheck: BotCheckConfig;
  /**
   * Our own analytics (kyp/backend/analytics.md section 5). `countsAutomatedBrowsers` is true only with
   * `ANALYTICS_TEST_TRAFFIC=allow`, which the test servers set and production refuses: headless and automated
   * browsers then count as people, so the end-to-end tests can check the numbers through the real path.
   */
  readonly analytics: { readonly countsAutomatedBrowsers: boolean };
  /** Error tracking (`SENTRY_*`, decision 0031 section 5); `dsn: null` sends nothing. */
  readonly monitoring: MonitoringConfig;
}

/** Thrown when variables are missing or wrong. The message names every one of them. */
export class ConfigError extends Error {
  readonly variables: readonly string[];

  constructor(problems: ReadonlyArray<{ variable: string; message: string }>) {
    const lines = problems.map((problem) => `  ${problem.variable}: ${problem.message}`);
    super(`Invalid environment variables (see .env.example):\n${lines.join('\n')}`);
    this.name = 'ConfigError';
    this.variables = problems.map((problem) => problem.variable);
  }
}

function deepFreeze<T extends object>(value: T): Readonly<T> {
  for (const child of Object.values(value)) {
    if (typeof child === 'object' && child !== null) {
      deepFreeze(child);
    }
  }
  return Object.freeze(value);
}

/** True when `keyHex` is the current or an older `ENCRYPTION_KEY`: then a rotation would change it too. */
function usesAnEncryptionKey(
  keyHex: string,
  env: { ENCRYPTION_KEY: string; ENCRYPTION_KEYS_PREVIOUS: ReadonlyArray<{ keyHex: string }> },
): boolean {
  const encryptionKeys = [
    env.ENCRYPTION_KEY,
    ...env.ENCRYPTION_KEYS_PREVIOUS.map((key) => key.keyHex),
  ];
  return encryptionKeys.some(
    (encryptionKey) => encryptionKey.toLowerCase() === keyHex.toLowerCase(),
  );
}

/** Check plain environment values and build the config. Throws `ConfigError` naming every bad variable. */
export function parseConfig(environment: Record<string, string | undefined>): Config {
  const result = EnvironmentSchema.safeParse(environment);
  const storage = checkStorageConfig(environment);
  const monitoring = checkMonitoringConfig(environment, result.data?.NODE_ENV ?? 'development');
  if (!result.success || !storage.success || !monitoring.success) {
    throw new ConfigError([
      ...(result.success
        ? []
        : result.error.issues.map((issue) => ({
            variable: issue.path.join('.'),
            message: issue.message,
          }))),
      ...(storage.success ? [] : storage.problems),
      ...(monitoring.success ? [] : monitoring.problems),
    ]);
  }
  const env = result.data;
  const isProduction = env.NODE_ENV === 'production';
  const httpOrigins = (['WEB_ORIGIN', 'ADMIN_ORIGIN'] as const).filter((name) =>
    env[name].startsWith('http:'),
  );
  const productionProblems = isProduction
    ? [
        ...httpOrigins.map((variable) => ({ variable, message: 'must use https in production' })),
        ...(env.API_WEBSITE_SECRET === undefined
          ? [{ variable: 'API_WEBSITE_SECRET', message: 'is required in production' }]
          : []),
        ...(env.BOT_CHECK_MODE === 'test'
          ? [{ variable: 'BOT_CHECK_MODE', message: 'cannot be test in production' }]
          : []),
        ...(env.ANALYTICS_TEST_TRAFFIC === undefined
          ? []
          : [{ variable: 'ANALYTICS_TEST_TRAFFIC', message: 'cannot be set in production' }]),
        ...(usesAnEncryptionKey(env.HASH_KEY, env)
          ? [{ variable: 'HASH_KEY', message: 'must not be an ENCRYPTION_KEY in production' }]
          : []),
      ]
    : [];
  const botCheckProblems =
    env.BOT_CHECK_MODE === 'turnstile' && env.BOT_CHECK_SECRET_KEY === undefined
      ? [
          {
            variable: 'BOT_CHECK_SECRET_KEY',
            message: 'is required when BOT_CHECK_MODE is turnstile',
          },
        ]
      : [];
  if (productionProblems.length > 0 || botCheckProblems.length > 0) {
    throw new ConfigError([...productionProblems, ...botCheckProblems]);
  }
  const botCheck: BotCheckConfig =
    env.BOT_CHECK_MODE === 'turnstile' && env.BOT_CHECK_SECRET_KEY !== undefined
      ? { mode: 'turnstile', secretKey: env.BOT_CHECK_SECRET_KEY }
      : { mode: 'test' };

  return deepFreeze({
    environment: env.NODE_ENV,
    isProduction,
    log: { level: env.LOG_LEVEL },
    server: { host: env.API_HOST, port: env.API_PORT, trustedProxies: env.API_TRUSTED_PROXIES },
    docs: { enabled: !isProduction },
    database: { url: env.DATABASE_URL, poolMax: env.DATABASE_POOL_MAX },
    redis: { url: env.REDIS_URL },
    sites: { webOrigin: env.WEB_ORIGIN, adminOrigin: env.ADMIN_ORIGIN },
    cookies: {
      adminSecure: env.ADMIN_ORIGIN.startsWith('https:'),
      webSecure: env.WEB_ORIGIN.startsWith('https:'),
    },
    internal: { secret: env.API_INTERNAL_SECRET },
    website: { secret: env.API_WEBSITE_SECRET ?? null },
    encryption: {
      current: { version: env.ENCRYPTION_KEY_VERSION, keyHex: env.ENCRYPTION_KEY },
      previous: env.ENCRYPTION_KEYS_PREVIOUS,
    },
    hashing: { keyHex: env.HASH_KEY },
    storage: storage.config,
    games: { keyPrefix: env.GAME_KEY_PREFIX },
    botCheck,
    analytics: { countsAutomatedBrowsers: env.ANALYTICS_TEST_TRAFFIC === 'allow' },
    monitoring: monitoring.config,
  });
}

/** Read the real process environment. Called once, by main.ts. */
export function loadConfig(): Config {
  return parseConfig(process.env);
}
