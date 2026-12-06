/**
 * Starts a second copy of the local proxy for one test run: the same image, `nginx.conf` and templates as
 * the `proxy` service in docker-compose.yml, on the Compose network so it reaches Garage, but asking a
 * stub check service on this machine instead of the API. It listens on a free port, so it never collides
 * with the developer's own proxy on 8080.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '../../../..');
const PROXY_FOLDER = path.join(REPOSITORY_ROOT, 'infrastructure/proxy');
/** docker-compose.yml names the project `zappyo`, so its network is `zappyo_default`. */
const COMPOSE_NETWORK = 'zappyo_default';

export interface ProxyContainer {
  /** `http://127.0.0.1:<port>`. */
  origin: string;
  port: number;
  logs(): string;
  stop(): void;
}

/** The proxy image named in docker-compose.yml, so the test runs exactly what developers run. */
function composeProxyImage(): string {
  const compose = readFileSync(path.join(REPOSITORY_ROOT, 'docker-compose.yml'), 'utf8');
  const image = /^\s+image:\s+(nginx:\S+)\s*$/m.exec(compose)?.[1];
  if (image === undefined) {
    throw new Error('docker-compose.yml names no nginx image.');
  }
  return image;
}

function docker(args: string[]): string {
  return execFileSync('docker', args, { encoding: 'utf8' }).trim();
}

export async function startProxyContainer(options: {
  /** The port of the stub check service on this machine. */
  checkServicePort: number;
  environment: Readonly<Record<string, string>>;
}): Promise<ProxyContainer> {
  const name = `zappyo-proxy-test-${randomUUID().slice(0, 8)}`;
  const environment: Record<string, string> = {
    NGINX_ENVSUBST_OUTPUT_DIR: '/etc/nginx/conf.d',
    PROXY_GAME_DOMAIN: 'games.localhost',
    PROXY_GARAGE_WEB_UPSTREAM: 'garage:3902',
    PROXY_GARAGE_WEB_ROOT_DOMAIN: 'web.garage.localhost',
    PROXY_API_UPSTREAM: `host.docker.internal:${String(options.checkServicePort)}`,
    ...options.environment,
  };
  docker([
    'run',
    '--detach',
    '--name',
    name,
    '--network',
    COMPOSE_NETWORK,
    '--add-host',
    'host.docker.internal:host-gateway',
    '--publish',
    '127.0.0.1::8080',
    '--volume',
    `${path.join(PROXY_FOLDER, 'nginx.conf')}:/etc/nginx/nginx.conf:ro`,
    '--volume',
    `${path.join(PROXY_FOLDER, 'templates')}:/etc/nginx/templates:ro`,
    ...Object.entries(environment).flatMap(([key, value]) => ['--env', `${key}=${value}`]),
    composeProxyImage(),
  ]);
  const stop = (): void => {
    execFileSync('docker', ['rm', '--force', name], { stdio: 'ignore' });
  };
  const logs = (): string =>
    execFileSync('docker', ['logs', '--tail', '60', name], { encoding: 'utf8', stdio: 'pipe' });

  try {
    const mapping = docker(['port', name, '8080/tcp']).split('\n')[0] ?? '';
    const port = Number(mapping.slice(mapping.lastIndexOf(':') + 1));
    const origin = `http://127.0.0.1:${String(port)}`;
    await waitUntilHealthy(origin, logs);
    return { origin, port, logs, stop };
  } catch (error) {
    stop();
    throw error;
  }
}

async function waitUntilHealthy(origin: string, logs: () => string): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${origin}/__zappyo/health`);
      if (response.status === 204) {
        return;
      }
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`The test proxy did not start:\n${logs()}`);
}
