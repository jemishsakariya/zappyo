/**
 * The image smoke test (P1-PL-07): builds the four app images, starts each on the Compose network with
 * the local `.env`, waits until Docker reports it healthy, then calls its readiness check from inside the
 * container and checks it does not run as root. Removes its containers at the end, pass or fail.
 *
 * Usage: pnpm docker:smoke [--skip-build]
 * Needs: `docker compose up -d` (PostgreSQL, Valkey, Garage) and `pnpm setup` (buckets, migrations).
 * Behind a network that re-signs TLS, set DOCKER_BUILD_EXTRA_CA to its certificate file.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  containerEnvironment,
  containerNameOf,
  SMOKE_APPS,
  variableNamesOf,
  type SmokeApp,
} from './src/docker/smoke-plan.js';
import { readDockerSmokeEnv } from './src/lib/env.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const HEALTHY_WITHIN_MS = 120_000;

function docker(args: readonly string[]): string {
  return execFileSync('docker', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

function say(line: string): void {
  process.stdout.write(`${line}\n`);
}

function imageOf(app: SmokeApp): string {
  return `zappyo-${app.name}:smoke`;
}

function build(app: SmokeApp, extraCaFile: string | null): void {
  say(`Building ${imageOf(app)}…`);
  const secret = extraCaFile === null ? [] : ['--secret', `id=extra_ca,src=${extraCaFile}`];
  const result = spawnSync(
    'docker',
    [
      'build',
      '-q',
      ...secret,
      '-f',
      `infrastructure/docker/${app.name}.Dockerfile`,
      '-t',
      imageOf(app),
      '.',
    ],
    { cwd: ROOT, stdio: 'inherit' },
  );
  if (result.status !== 0) {
    throw new Error(`The ${app.name} image did not build.`);
  }
}

/** The network the Compose services are on (their `postgres` container's). */
function composeNetwork(): string {
  const postgres = docker(['compose', 'ps', '-q', 'postgres']);
  if (postgres === '') {
    throw new Error('The Compose services are not running: run `docker compose up -d` first.');
  }
  const networks = docker([
    'inspect',
    postgres,
    '--format',
    '{{range $name, $_ := .NetworkSettings.Networks}}{{$name}} {{end}}',
  ]);
  const [network] = networks.split(' ');
  if (network === undefined || network === '') {
    throw new Error('Could not find the Compose network.');
  }
  return network;
}

function removeContainers(): void {
  for (const app of SMOKE_APPS) {
    spawnSync('docker', ['rm', '-f', containerNameOf(app.name)], { stdio: 'ignore' });
  }
}

async function waitUntilHealthy(app: SmokeApp): Promise<void> {
  const name = containerNameOf(app.name);
  const deadline = Date.now() + HEALTHY_WITHIN_MS;
  while (Date.now() < deadline) {
    const state = docker([
      'inspect',
      name,
      '--format',
      '{{.State.Status}} {{.State.Health.Status}}',
    ]);
    if (state === 'running healthy') {
      return;
    }
    if (state.startsWith('exited') || state.endsWith('unhealthy')) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  say(spawnSync('docker', ['logs', '--tail', '40', name], { encoding: 'utf8' }).stdout);
  throw new Error(`${name} did not become healthy.`);
}

const { values, extraCaFile } = readDockerSmokeEnv();
const env = containerEnvironment(
  values,
  variableNamesOf(readFileSync(path.join(ROOT, '.env.example'), 'utf8')),
);
const envDirectory = mkdtempSync(path.join(tmpdir(), 'zappyo-smoke-'));
const envFile = path.join(envDirectory, 'app.env');
writeFileSync(
  envFile,
  Object.entries(env)
    .map(([name, value]) => `${name}=${value}`)
    .join('\n'),
  { mode: 0o600 },
);

try {
  if (!process.argv.includes('--skip-build')) {
    for (const app of SMOKE_APPS) {
      build(app, extraCaFile);
    }
  }
  const network = composeNetwork();
  removeContainers();
  for (const app of SMOKE_APPS) {
    docker([
      'run',
      '-d',
      '--name',
      containerNameOf(app.name),
      '--network',
      network,
      '--env-file',
      envFile,
      imageOf(app),
    ]);
  }
  for (const app of SMOKE_APPS) {
    await waitUntilHealthy(app);
    const name = containerNameOf(app.name);
    const answer = docker([
      'exec',
      name,
      'wget',
      '-q',
      '-O',
      '-',
      `http://127.0.0.1:${String(app.port)}${app.readyPath}`,
    ]);
    const user = docker(['exec', name, 'id', '-u']);
    if (user === '0') {
      throw new Error(`${name} runs as root.`);
    }
    say(`${app.name}: healthy, ${app.readyPath} → ${answer}, user ${user}`);
  }
  say('All four images start and answer their health checks.');
} finally {
  removeContainers();
  rmSync(envDirectory, { recursive: true, force: true });
}
