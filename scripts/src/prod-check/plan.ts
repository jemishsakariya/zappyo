/**
 * The settings of the production-stack check (`pnpm prod:check`, P8-PL-04). The stack runs from
 * docker-compose.prod.yml unchanged, with production settings everywhere (NODE_ENV=production, HTTPS
 * origins, Turnstile mode, real limits), and only what a test machine cannot have replaced:
 *
 * - the domain is `zappyo.test`, reached through 127.0.0.1 with a certificate from a test authority made for
 *   the run;
 * - mail goes to a Mailpit container, and ClamAV keeps the signatures its image ships with;
 * - every secret is random, made for the run, and thrown away with the stack.
 *
 * check/compose.check.yml adds those two containers and the network the visitor-address check uses;
 * check/compose.check-players.yml is the one step that is not production: at the end, it restarts the API
 * with its bot check in test mode, and the check opens sign-up in the settings as an admin would, so two
 * players can sign up (see prod-check.ts).
 */
import { randomBytes } from 'node:crypto';

export const PROD_CHECK_PROJECT = 'zappyo-prod-check';
export const CHECK_DOMAIN = 'zappyo.test';
/** The first letter of game keys on the checked stack: production's (decision 0039). */
export const CHECK_GAME_KEY_PREFIX = 'g';
export const CHECK_IMAGE_REPOSITORY = 'zappyo-check';
export const CHECK_IMAGE_TAG = 'local';
export const RELEASE_IMAGES = ['web', 'admin', 'api', 'worker', 'migrate'] as const;

/** The edge network of the check: unusual, so it does not collide with a developer's own networks. */
export const CHECK_EDGE_SUBNET = '10.213.77.0/24';
export const CHECK_PROXY_ADDRESS = '10.213.77.10';
/**
 * A network inside one of Cloudflare's published ranges (proxy/production/cloudflare-ips.conf), with the
 * proxy on it: a client container there stands in for Cloudflare. While the check runs, this machine
 * routes 173.245.48.0/24 to it; nothing in the check sends anything to the real Cloudflare.
 */
export const CLOUDFLARE_STAND_IN_SUBNET = '173.245.48.0/24';
export const CLOUDFLARE_STAND_IN_PROXY_ADDRESS = '173.245.48.10';
export const CLOUDFLARE_STAND_IN_CLIENT_ADDRESS = '173.245.48.20';

export function imageTagOf(image: (typeof RELEASE_IMAGES)[number]): string {
  return `${CHECK_IMAGE_REPOSITORY}/${image}:${CHECK_IMAGE_TAG}`;
}

/** How a stack names its hosts under the registered domain (decision 0039). */
export interface StackNaming {
  /** The website's host; the registered domain itself in production. */
  siteHost?: string;
  /** Put before www., admin., assets. and uploads.: empty in production, `staging-` on staging. */
  hostPrefix?: string;
}

/**
 * The hosts of a stack, as the production proxy names them: every one a single label under the registered
 * domain, which is also the game domain ({gameKey}.domain and preview-{gameKey}.domain).
 */
export function hostsOf(
  domain: string,
  naming: StackNaming = {},
): {
  web: string;
  www: string;
  admin: string;
  assets: string;
  uploads: string;
  gameDomain: string;
} {
  const prefix = naming.hostPrefix ?? '';
  return {
    web: naming.siteHost ?? domain,
    www: `${prefix}www.${domain}`,
    admin: `${prefix}admin.${domain}`,
    assets: `${prefix}assets.${domain}`,
    uploads: `${prefix}uploads.${domain}`,
    gameDomain: domain,
  };
}

export type RandomHex = (bytes: number) => string;

export const randomHex: RandomHex = (bytes) => randomBytes(bytes).toString('hex');

/**
 * The environment file of the check: every variable docker-compose.prod.yml requires
 * (infrastructure/production/production.env.example), with values for this run.
 */
export function checkEnvironment(options: {
  httpPort: number;
  httpsPort: number;
  tlsDirectory: string;
  random?: RandomHex;
}): Record<string, string> {
  const random = options.random ?? randomHex;
  return {
    ZAPPYO_DOMAIN: CHECK_DOMAIN,
    ZAPPYO_SITE_HOST: CHECK_DOMAIN,
    ZAPPYO_HOST_PREFIX: '',
    GAME_KEY_PREFIX: CHECK_GAME_KEY_PREFIX,
    ZAPPYO_IMAGE_REPOSITORY: CHECK_IMAGE_REPOSITORY,
    ZAPPYO_IMAGE_TAG: CHECK_IMAGE_TAG,
    ZAPPYO_TLS_DIR: options.tlsDirectory,
    ZAPPYO_PUBLISH_ADDRESS: '127.0.0.1',
    ZAPPYO_HTTP_PORT: String(options.httpPort),
    ZAPPYO_HTTPS_PORT: String(options.httpsPort),
    ZAPPYO_EDGE_SUBNET: CHECK_EDGE_SUBNET,
    ZAPPYO_PROXY_ADDRESS: CHECK_PROXY_ADDRESS,
    POSTGRES_PASSWORD: random(24),
    POSTGRES_APP_PASSWORD: random(24),
    REDIS_PASSWORD: random(24),
    API_INTERNAL_SECRET: random(32),
    API_WEBSITE_SECRET: random(32),
    REVALIDATE_SECRET: random(32),
    ENCRYPTION_KEY: random(32),
    HASH_KEY: random(32),
    GARAGE_RPC_SECRET: random(32),
    GARAGE_ADMIN_TOKEN: random(32),
    STORAGE_API_ACCESS_KEY_ID: `GK${random(12)}`,
    STORAGE_API_SECRET_ACCESS_KEY: random(32),
    STORAGE_WORKER_ACCESS_KEY_ID: `GK${random(12)}`,
    STORAGE_WORKER_SECRET_ACCESS_KEY: random(32),
    STORAGE_BACKUP_ACCESS_KEY_ID: `GK${random(12)}`,
    STORAGE_BACKUP_SECRET_ACCESS_KEY: random(32),
    // Cloudflare's documented test keys: the website may render the widget; no test signs up in
    // production mode, so the API never sends the secret anywhere.
    BOT_CHECK_SITE_KEY: '1x00000000000000000000AA',
    BOT_CHECK_SECRET_KEY: '1x0000000000000000000000000000000AA',
    SMTP_HOST: 'mailpit',
    SMTP_PORT: '1025',
    SMTP_SECURE: 'false',
    EMAIL_FROM: `Zappyo check <no-reply@${CHECK_DOMAIN}>`,
    CLAMAV_NO_FRESHCLAMD: 'true',
  };
}

/** `NAME=value` lines; no value of the check holds a newline, a quote or a `$`. */
export function envFileText(values: Readonly<Record<string, string>>): string {
  return `${Object.entries(values)
    .map(([name, value]) => {
      if (/[\n"'$]/.test(value)) {
        throw new Error(`${name} holds a character an environment file cannot carry.`);
      }
      return `${name}=${value}`;
    })
    .join('\n')}\n`;
}

/** `docker compose` with the project, files and environment file of the check. */
export function composeArguments(options: { envFile: string; withPlayers?: boolean }): string[] {
  return [
    'compose',
    '-p',
    PROD_CHECK_PROJECT,
    '-f',
    'docker-compose.prod.yml',
    '-f',
    'infrastructure/production/check/compose.check.yml',
    ...(options.withPlayers === true
      ? ['-f', 'infrastructure/production/check/compose.check-players.yml']
      : []),
    '--env-file',
    options.envFile,
  ];
}
