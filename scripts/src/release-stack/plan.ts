/**
 * The release stack of the end-to-end tests (`pnpm release-stack`, P8-PL-11, decision 0034): the five release
 * images in docker-compose.prod.yml, started with the test settings of check/compose.e2e.yml, so the whole
 * end-to-end suite (the 23 scenarios with it) runs against what a server runs.
 *
 * It borrows the production-stack check's settings (scripts/src/prod-check/plan.ts): every secret random and
 * made for the run, mail to Mailpit, ClamAV with the signatures its image ships with. What differs:
 *
 * - the domain is `zappyo.localhost`. Browsers send every `*.localhost` name to this machine on their own;
 *   the CI job also names the fixed hosts in /etc/hosts for the test runner's own requests;
 * - the proxy listens on 80 and 443, so the origins the apps are configured with (`https://admin.…`, no port)
 *   are the ones the browsers use;
 * - the tests get their own doors on 127.0.0.1 (compose.e2e.yml) and the variables to use them
 *   (`testEnvironment`).
 */
import { checkEnvironment, hostsOf, type RandomHex } from '../prod-check/plan.js';

export const RELEASE_STACK_PROJECT = 'zappyo-e2e';
export const RELEASE_STACK_DOMAIN = 'zappyo.localhost';
export const RELEASE_STACK_OVERRIDE = 'infrastructure/production/check/compose.e2e.yml';
/** Not the production-stack check's subnet, so both can run on one machine. */
export const RELEASE_STACK_EDGE_SUBNET = '10.213.78.0/24';
export const RELEASE_STACK_PROXY_ADDRESS = '10.213.78.10';
/** The worker's container, where the analytics scenarios run the worker's jobs (`node dist/run-job.js`). */
export const RELEASE_STACK_WORKER_CONTAINER = `${RELEASE_STACK_PROJECT}-worker-1`;

/** The ports on 127.0.0.1 compose.e2e.yml publishes for the tests, besides the proxy's 80 and 443. */
export interface TestPorts {
  api: number;
  web: number;
  postgres: number;
  redis: number;
  garage: number;
  mailpit: number;
}

export const TEST_PORT_NAMES = ['api', 'web', 'postgres', 'redis', 'garage', 'mailpit'] as const;

/** The environment file of the stack: the check's production settings, this stack's domain and doors. */
export function stackEnvironment(options: {
  ports: TestPorts;
  tlsDirectory: string;
  random?: RandomHex;
}): Record<string, string> {
  const { ports } = options;
  return {
    ...checkEnvironment({
      httpPort: 80,
      httpsPort: 443,
      tlsDirectory: options.tlsDirectory,
      ...(options.random === undefined ? {} : { random: options.random }),
    }),
    ZAPPYO_DOMAIN: RELEASE_STACK_DOMAIN,
    ZAPPYO_EDGE_SUBNET: RELEASE_STACK_EDGE_SUBNET,
    ZAPPYO_PROXY_ADDRESS: RELEASE_STACK_PROXY_ADDRESS,
    EMAIL_FROM: `Zappyo tests <no-reply@${RELEASE_STACK_DOMAIN}>`,
    E2E_API_PORT: String(ports.api),
    E2E_WEB_PORT: String(ports.web),
    E2E_POSTGRES_PORT: String(ports.postgres),
    E2E_REDIS_PORT: String(ports.redis),
    E2E_GARAGE_PORT: String(ports.garage),
    E2E_MAILPIT_PORT: String(ports.mailpit),
  };
}

/**
 * What the end-to-end tests read to use the stack instead of starting their own servers (tests/e2e/
 * playwright.config.ts, `E2E_*`), and the variables their fixtures read from `.env` locally, pointed at the
 * stack's doors. The storage key is the worker's: it reads quarantine as the scenarios do.
 */
export function testEnvironment(options: {
  stack: Readonly<Record<string, string>>;
  ports: TestPorts;
  /** The run's authority. */
  caFile: string;
  /** The run's authority with the certificates Node already trusted. */
  nodeCaBundle: string;
  firefoxPoliciesFile: string;
}): Record<string, string> {
  const { stack, ports } = options;
  const hosts = hostsOf(RELEASE_STACK_DOMAIN);
  const value = (name: string): string => {
    const found = stack[name];
    if (found === undefined) {
      throw new Error(`The stack's settings have no ${name}.`);
    }
    return found;
  };
  return {
    E2E_EXTERNAL_SERVERS: 'true',
    E2E_ADMIN_ORIGIN: `https://${hosts.admin}`,
    E2E_WEB_ORIGIN: `https://${hosts.web}`,
    E2E_API_URL: `http://127.0.0.1:${String(ports.api)}`,
    E2E_WEB_INTERNAL_URL: `http://127.0.0.1:${String(ports.web)}`,
    E2E_GAME_HOST_ADDRESS: '127.0.0.1:443',
    E2E_WORKER_CONTAINER: RELEASE_STACK_WORKER_CONTAINER,
    WEB_ORIGIN: `https://${hosts.web}`,
    ADMIN_ORIGIN: `https://${hosts.admin}`,
    GAME_DOMAIN: hosts.gameDomain,
    GAME_DOMAIN_PROTOCOL: 'https',
    DATABASE_URL: `postgresql://zappyo:${value('POSTGRES_PASSWORD')}@127.0.0.1:${String(ports.postgres)}/zappyo`,
    REDIS_URL: `redis://:${value('REDIS_PASSWORD')}@127.0.0.1:${String(ports.redis)}`,
    MAILPIT_URL: `http://127.0.0.1:${String(ports.mailpit)}`,
    SMTP_HOST: 'mailpit',
    STORAGE_ENDPOINT: `http://127.0.0.1:${String(ports.garage)}`,
    STORAGE_PUBLIC_ENDPOINT: `https://${hosts.uploads}`,
    STORAGE_REGION: 'garage',
    STORAGE_ACCESS_KEY_ID: value('STORAGE_WORKER_ACCESS_KEY_ID'),
    STORAGE_SECRET_ACCESS_KEY: value('STORAGE_WORKER_SECRET_ACCESS_KEY'),
    STORAGE_FORCE_PATH_STYLE: 'true',
    STORAGE_BUCKET_QUARANTINE: 'zappyo-quarantine',
    STORAGE_BUCKET_GAMES: 'zappyo-games',
    STORAGE_BUCKET_MEDIA: 'zappyo-media',
    STORAGE_MEDIA_PUBLIC_BASE_URL: `https://${hosts.assets}`,
    API_INTERNAL_SECRET: value('API_INTERNAL_SECRET'),
    REVALIDATE_SECRET: value('REVALIDATE_SECRET'),
    // The test runner's own HTTPS requests trust the run's authority; Firefox through the policy file
    // Playwright's Firefox reads (Chromium and WebKit: the CI job's trust step).
    NODE_EXTRA_CA_CERTS: options.nodeCaBundle,
    PLAYWRIGHT_FIREFOX_POLICIES_JSON: options.firefoxPoliciesFile,
    E2E_RELEASE_STACK_CA: options.caFile,
    E2E_RELEASE_STACK_HOSTS: hostsFileLine(),
  };
}

/** The variables of `testEnvironment` that hold a secret of the run (masked in CI logs). */
export const SECRET_TEST_VARIABLES = [
  'DATABASE_URL',
  'REDIS_URL',
  'STORAGE_SECRET_ACCESS_KEY',
  'API_INTERNAL_SECRET',
  'REVALIDATE_SECRET',
] as const;

/** Firefox's enterprise policy that installs the run's authority (read through PLAYWRIGHT_FIREFOX_POLICIES_JSON). */
export function firefoxPolicies(caFile: string): string {
  return `${JSON.stringify({ policies: { Certificates: { Install: [caFile] } } }, null, 2)}\n`;
}

/** The /etc/hosts line for the stack's fixed hosts; game hosts are reached through the tests' own routing. */
export function hostsFileLine(): string {
  const hosts = hostsOf(RELEASE_STACK_DOMAIN);
  return `127.0.0.1 ${[hosts.web, `www.${hosts.web}`, hosts.admin, hosts.assets, hosts.uploads].join(' ')}`;
}

/** `docker compose` with the project, files and environment file of the release stack. */
export function stackComposeArguments(envFile: string): string[] {
  return [
    'compose',
    '-p',
    RELEASE_STACK_PROJECT,
    '-f',
    'docker-compose.prod.yml',
    '-f',
    RELEASE_STACK_OVERRIDE,
    '--env-file',
    envFile,
  ];
}
