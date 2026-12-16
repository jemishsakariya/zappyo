/**
 * What the image smoke test starts and checks (P1-PL-07): the four app images, each on the Compose
 * network, configured from the local `.env` with the service addresses the containers see.
 */

export type SmokeApp = {
  name: 'api' | 'worker' | 'web' | 'admin';
  /** The port the app listens on inside its container. */
  port: number;
  /** The check the smoke test calls once Docker reports the container healthy. */
  readyPath: string;
};

export const SMOKE_APPS: readonly SmokeApp[] = [
  { name: 'api', port: 4000, readyPath: '/health/ready' },
  { name: 'worker', port: 4002, readyPath: '/health/ready' },
  { name: 'web', port: 3000, readyPath: '/internal/health' },
  { name: 'admin', port: 3001, readyPath: '/internal/health' },
];

export const SMOKE_PREFIX = 'zappyo-smoke';

export function containerNameOf(app: SmokeApp['name']): string {
  return `${SMOKE_PREFIX}-${app}`;
}

/** The variables only developer tools read; they never go into an app container. */
const NOT_FOR_CONTAINERS = new Set(['DOCKER_BUILD_EXTRA_CA', 'DATABASE_TEST_URL', 'MAILPIT_URL']);

/** Points a `localhost` URL at a Compose service, keeping its port, path and credentials. */
function onService(value: string | undefined, host: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const url = new URL(value);
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
    url.hostname = host;
  }
  return url.toString().replace(/\/$/, value.endsWith('/') ? '/' : '');
}

function isLocalHost(host: string | undefined): boolean {
  return host === 'localhost' || host === '127.0.0.1';
}

/**
 * The environment of one app container: the `.env` values the apps read, with the database, Redis,
 * storage, ClamAV, mail catcher and API addresses moved from `localhost` to the Compose service names. Process variables of
 * this machine (PATH, HOME, proxies) are left out: only names `.env.example` uses are passed. `NODE_ENV`
 * comes from `.env` too (development locally): production settings need HTTPS origins and a mail server.
 */
export function containerEnvironment(
  values: Readonly<Record<string, string>>,
  knownNames: ReadonlySet<string>,
): Record<string, string> {
  const picked = Object.fromEntries(
    Object.entries(values).filter(
      ([name]) => knownNames.has(name) && !NOT_FOR_CONTAINERS.has(name),
    ),
  );
  const moved = {
    DATABASE_URL: onService(picked.DATABASE_URL, 'postgres'),
    REDIS_URL: onService(picked.REDIS_URL, 'redis'),
    STORAGE_ENDPOINT: onService(picked.STORAGE_ENDPOINT, 'garage'),
    API_INTERNAL_URL: `http://${containerNameOf('api')}:4000`,
    CLAMAV_HOST: isLocalHost(picked.CLAMAV_HOST) ? 'clamav' : picked.CLAMAV_HOST,
    SMTP_HOST: isLocalHost(picked.SMTP_HOST) ? 'mailpit' : picked.SMTP_HOST,
  };
  return Object.fromEntries(
    Object.entries({ ...picked, ...moved }).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
}

/** The variable names `.env.example` lists (`NAME=value` lines). */
export function variableNamesOf(envExample: string): Set<string> {
  return new Set(
    envExample
      .split('\n')
      .map((line) => /^([A-Z][A-Z0-9_]*)=/.exec(line.trim())?.[1])
      .filter((name): name is string => name !== undefined),
  );
}
