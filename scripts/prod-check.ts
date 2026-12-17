/**
 * The production-stack check (P8-PL-04, P8-BE-03): builds the five release images, starts
 * docker-compose.prod.yml with production settings on this machine (scripts/src/prod-check/plan.ts says
 * exactly what differs from a server), and checks it from the outside:
 *
 *  1. the stack's shape: only the proxy publishes ports, read-only file systems, no-new-privileges, no app
 *     running as root, the migrate step finished, the data network is internal;
 *  2. PostgreSQL, Valkey, Garage and ClamAV cannot be reached from the website's network or from another
 *     network, and the API serves no /docs in production;
 *  3. plain HTTP sends known hosts to HTTPS and drops the rest;
 *  4. every game file header (infrastructure/proxy/test/game-headers.integration.test.ts) through the proxy;
 *  5. the outside-access checks (tests/outside-access): refused paths, Swagger UI, quarantine, a build
 *     that is not live, the security headers of each host type;
 *  6. the visitor's address: believed from Cloudflare's ranges only (real-ip.ts);
 *  7. the player checks (an admin route with a player session, CSRF, another player's account), after the
 *     API restarts with its bot check in test mode so two players can sign up.
 *
 * The stack is removed at the end, pass or fail, volumes included; `--keep` leaves it running to look at.
 *
 * Usage: pnpm prod:check [--skip-build] [--keep]
 * Needs: Docker with Compose, openssl, and the workspace built (`pnpm build`). Behind a network that
 * re-signs TLS, set DOCKER_BUILD_EXTRA_CA to its certificate file.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { buildImage } from './src/docker/build-image.js';
import { readProdCheckEnv } from './src/lib/env.js';
import {
  CHECK_DOMAIN,
  CHECK_PROXY_ADDRESS,
  checkEnvironment,
  CLOUDFLARE_STAND_IN_PROXY_ADDRESS,
  composeArguments,
  envFileText,
  hostsOf,
  imageTagOf,
  PROD_CHECK_PROJECT,
  RELEASE_IMAGES,
} from './src/prod-check/plan.js';
import {
  reachedDataStores,
  STATUS_PROBE_SCRIPT,
  TCP_PROBE_SCRIPT,
  type TcpProbe,
} from './src/prod-check/probes.js';
import {
  LOGIN_ATTEMPTS_SCRIPT,
  LOGIN_LIMIT,
  realIpProblems,
  VISITORS,
} from './src/prod-check/real-ip.js';
import { checkFiles, WRITE_OBJECTS_SCRIPT } from './src/prod-check/seed.js';
import {
  containerFactsOf,
  isInternalNetwork,
  stackProblems,
} from './src/prod-check/stack-shape.js';
import { makeCheckCertificates } from './src/prod-check/tls.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const HOSTS = hostsOf(CHECK_DOMAIN);
const DATA_STORES: ReadonlyArray<readonly [string, number]> = [
  ['postgres', 5432],
  ['redis', 6379],
  ['garage', 3900],
  ['garage', 3902],
  ['garage', 3903],
  ['clamav', 3310],
];

function say(line: string): void {
  process.stdout.write(`${line}\n`);
}

function run(command: string, args: readonly string[], input?: string): string {
  return execFileSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    ...(input === undefined ? {} : { input }),
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
}

/** Two free ports on this machine for the proxy's HTTP and HTTPS. */
async function freePorts(count: number): Promise<number[]> {
  const ports: number[] = [];
  for (let index = 0; index < count; index += 1) {
    ports.push(
      await new Promise<number>((resolve, reject) => {
        const server = createServer();
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
          const address = server.address();
          const port = typeof address === 'object' && address !== null ? address.port : 0;
          server.close(() => resolve(port));
        });
      }),
    );
  }
  return ports;
}

/** A plain-HTTP request to the published port 80 stand-in; `closed` when the proxy drops it. */
function plainHttp(
  port: number,
  host: string,
): Promise<{ status: number | 'closed'; location?: string }> {
  return new Promise((resolve) => {
    const outgoing = httpRequest(
      { host: '127.0.0.1', port, path: '/games?page=2', headers: { host }, agent: false },
      (response) => {
        response.resume();
        resolve({
          status: response.statusCode ?? 0,
          ...(response.headers.location === undefined
            ? {}
            : { location: response.headers.location }),
        });
      },
    );
    outgoing.setTimeout(10_000, () => outgoing.destroy());
    outgoing.on('error', () => resolve({ status: 'closed' }));
    outgoing.end();
  });
}

const flags = new Set(process.argv.slice(2));
const { processEnvironment, extraCaFile, nodeExtraCaCerts } = readProdCheckEnv();
const work = mkdtempSync(path.join(tmpdir(), 'zappyo-prod-check-'));
const caDirectory = path.join(work, 'ca');
const tlsDirectory = path.join(work, 'tls');
mkdirSync(caDirectory);
mkdirSync(tlsDirectory);
const envFile = path.join(work, 'check.env');
const caBundle = path.join(caDirectory, 'bundle.pem');

const results: Array<{ name: string; problems: string[] }> = [];

/** Run one named check; a thrown error counts as a failed check, and the next one still runs. */
async function check(name: string, body: () => string[] | Promise<string[]>): Promise<void> {
  say(`\n▶ ${name}`);
  try {
    const problems = await body();
    results.push({ name, problems });
    say(problems.length === 0 ? '  passed' : problems.map((line) => `  ✗ ${line}`).join('\n'));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    results.push({ name, problems: [message] });
    say(`  ✗ ${message}`);
  }
}

function compose(
  args: readonly string[],
  options: { withPlayers?: boolean; input?: string } = {},
): string {
  return run(
    'docker',
    [...composeArguments({ envFile, withPlayers: options.withPlayers === true }), ...args],
    options.input,
  );
}

/** A test run in another workspace package, with the check's authority trusted. */
function testRun(
  filter: string,
  vitestArgs: readonly string[],
  env: Record<string, string>,
): string[] {
  const result = spawnSync('pnpm', ['--filter', filter, 'exec', 'vitest', 'run', ...vitestArgs], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...processEnvironment, NODE_EXTRA_CA_CERTS: caBundle, ...env },
  });
  return result.status === 0
    ? []
    : [`${filter}: tests failed (exit code ${String(result.status)})`];
}

const outsideAccessEnv = (httpsPort: number): Record<string, string> => ({
  OUTSIDE_ACCESS_DOMAIN: CHECK_DOMAIN,
  OUTSIDE_ACCESS_CONNECT_TO: `127.0.0.1:${String(httpsPort)}`,
});

/** After the API is recreated, the proxy finds its new address within seconds (`resolve`). */
async function waitForApiThroughProxy(httpsPort: number): Promise<void> {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const answer = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        LOGIN_ATTEMPTS_SCRIPT.replace(
          "'/api/v1/auth/login', method: 'POST'",
          "'/api/v1/settings', method: 'GET'",
        ),
        '127.0.0.1',
        String(httpsPort),
        HOSTS.web,
        VISITORS.first,
        '1',
      ],
      { encoding: 'utf8', env: { ...processEnvironment, NODE_EXTRA_CA_CERTS: caBundle } },
    );
    if (answer.stdout.trim() === '[200]') {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error('The API did not answer through the proxy after it restarted.');
}

let failed = true;
try {
  const caFile = makeCheckCertificates({ caDirectory, tlsDirectory, domain: CHECK_DOMAIN });
  const trusted = nodeExtraCaCerts === null ? '' : `${readFileSync(nodeExtraCaCerts, 'utf8')}\n`;
  writeFileSync(caBundle, `${trusted}${readFileSync(caFile, 'utf8')}`);
  const [httpPort = 0, httpsPort = 0] = await freePorts(2);
  writeFileSync(envFile, envFileText(checkEnvironment({ httpPort, httpsPort, tlsDirectory })), {
    mode: 0o600,
  });

  if (!flags.has('--skip-build')) {
    for (const image of RELEASE_IMAGES) {
      say(`Building ${imageTagOf(image)}…`);
      buildImage({ root: ROOT, image, tag: imageTagOf(image), extraCaFile });
    }
  }

  say(`Starting the production stack as project ${PROD_CHECK_PROJECT}…`);
  compose(['down', '--volumes', '--remove-orphans']);
  try {
    compose(['up', '--detach', '--wait', '--wait-timeout', '900']);
  } catch (error) {
    say(compose(['ps', '--all']));
    say(compose(['logs', '--tail', '40']));
    throw error;
  }
  say(`The stack is up: https://${CHECK_DOMAIN} on 127.0.0.1:${String(httpsPort)}.`);

  const containerIds = compose(['ps', '--all', '--quiet']).split('\n').filter(Boolean);
  const containers = containerFactsOf(run('docker', ['inspect', ...containerIds]));
  const dataNetwork = `${PROD_CHECK_PROJECT}_data`;

  await check('The stack keeps its rules', () => [
    ...stackProblems(containers),
    ...(isInternalNetwork(run('docker', ['network', 'inspect', dataNetwork]))
      ? []
      : [`${dataNetwork} is not internal`]),
  ]);

  await check('The data stores cannot be reached from outside their network', () => {
    const probes: TcpProbe[] = [];
    for (const [service, port] of DATA_STORES) {
      probes.push({
        from: 'the website container',
        target: `${service}:${String(port)}`,
        answer: compose([
          'exec',
          '-T',
          'web',
          'node',
          '--input-type=module',
          '-e',
          TCP_PROBE_SCRIPT,
          service,
          String(port),
        ]),
      });
      const address = containers.find((container) => container.service === service)?.addresses[
        dataNetwork
      ];
      if (address === undefined) {
        probes.push({ from: 'check', target: service, answer: 'no address on the data network' });
        continue;
      }
      probes.push({
        from: 'a container on another network',
        target: `${address}:${String(port)}`,
        answer: run('docker', [
          'run',
          '--rm',
          '--network',
          'bridge',
          '--entrypoint',
          'node',
          imageTagOf('api'),
          '--input-type=module',
          '-e',
          TCP_PROBE_SCRIPT,
          address,
          String(port),
        ]),
      });
    }
    const docs = compose([
      'exec',
      '-T',
      'api',
      'node',
      '--input-type=module',
      '-e',
      STATUS_PROBE_SCRIPT,
      'http://127.0.0.1:4000/docs',
    ]);
    return [
      ...reachedDataStores(probes),
      ...(docs === '404' ? [] : [`The API answers /docs with ${docs} in production`]),
    ];
  });

  await check('Plain HTTP sends known hosts to HTTPS and drops the rest', async () => {
    const known = await plainHttp(httpPort, HOSTS.admin);
    const unknown = await plainHttp(httpPort, 'unknown.example');
    return [
      ...(known.status === 308 && known.location === `https://${HOSTS.admin}/games?page=2`
        ? []
        : [`admin over HTTP: ${String(known.status)} ${known.location ?? ''}`]),
      ...(unknown.status === 'closed'
        ? []
        : [`an unknown host over HTTP: ${String(unknown.status)}`]),
    ];
  });

  const files = checkFiles();
  await check('Test files are stored through the worker', () => {
    say(
      `  ${compose(
        ['exec', '-T', 'worker', 'node', '--input-type=module', '-e', WRITE_OBJECTS_SCRIPT],
        {
          input: JSON.stringify(files.objects),
        },
      )}`,
    );
    return [];
  });

  await check('Game files keep their headers through the proxy', () =>
    testRun(
      '@zappyo/proxy',
      ['--config', 'vitest.integration.config.ts', 'test/game-headers.integration.test.ts'],
      {
        GAME_HEADERS_TEST_BASE_URL: `https://${files.headerSamples.gameKey}.${HOSTS.gameDomain}/${files.headerSamples.buildId}/`,
        GAME_HEADERS_TEST_CONNECT_TO: `127.0.0.1:${String(httpsPort)}`,
      },
    ),
  );

  await check('Outside access: paths, storage and security headers', () =>
    testRun('@zappyo/outside-access', [], {
      ...outsideAccessEnv(httpsPort),
      OUTSIDE_ACCESS_QUARANTINE_KEY: files.quarantineKey,
      OUTSIDE_ACCESS_DRAFT_PAGE_URL: `https://${files.draftPage.gameKey}.${HOSTS.gameDomain}/${files.draftPage.buildId}/index.html`,
      OUTSIDE_ACCESS_GAME_FILE_URL: `https://${files.headerSamples.gameKey}.${HOSTS.gameDomain}/${files.headerSamples.buildId}/js/sample.js`,
    }),
  );

  await check('The visitor address is believed from Cloudflare only', () => {
    const attempts = (
      network: string,
      proxyAddress: string,
      visitor: string,
      count: number,
    ): number[] => {
      const output = run('docker', [
        'run',
        '--rm',
        '--network',
        network,
        '--volume',
        `${caBundle}:/tmp/check-ca.pem:ro`,
        '--env',
        'NODE_EXTRA_CA_CERTS=/tmp/check-ca.pem',
        '--entrypoint',
        'node',
        imageTagOf('api'),
        '--input-type=module',
        '-e',
        LOGIN_ATTEMPTS_SCRIPT,
        proxyAddress,
        '8443',
        HOSTS.web,
        visitor,
        String(count),
      ]);
      const parsed: unknown = JSON.parse(output);
      return Array.isArray(parsed) ? parsed.map(Number) : [];
    };
    const standIn = `${PROD_CHECK_PROJECT}_cloudflare-stand-in`;
    const edge = `${PROD_CHECK_PROJECT}_edge`;
    return realIpProblems({
      cloudflareFirst: attempts(
        standIn,
        CLOUDFLARE_STAND_IN_PROXY_ADDRESS,
        VISITORS.first,
        LOGIN_LIMIT + 1,
      ),
      cloudflareSecond: attempts(standIn, CLOUDFLARE_STAND_IN_PROXY_ADDRESS, VISITORS.second, 1),
      directSpoofed: attempts(edge, CHECK_PROXY_ADDRESS, VISITORS.spoofed, LOGIN_LIMIT + 1),
      directSpoofedAgain: attempts(edge, CHECK_PROXY_ADDRESS, VISITORS.spoofedAgain, 1),
    });
  });

  await check(
    'Players: admin routes, CSRF and other accounts (API bot check in test mode)',
    async () => {
      // Player sign-up starts closed (settings group `registration`); open it, as an admin would.
      compose([
        'exec',
        '-T',
        'postgres',
        'psql',
        '-U',
        'zappyo',
        '-d',
        'zappyo',
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        `UPDATE site_settings SET value = jsonb_set(value::jsonb, '{isOpen}', 'true') WHERE group_key = 'registration'`,
      ]);
      compose(['up', '--detach', '--wait', '--no-deps', 'api'], { withPlayers: true });
      await waitForApiThroughProxy(httpsPort);
      return testRun('@zappyo/outside-access', ['src/player-access.outside.test.ts'], {
        ...outsideAccessEnv(httpsPort),
        OUTSIDE_ACCESS_PLAYERS: 'register',
      });
    },
  );

  failed = results.some((result) => result.problems.length > 0);
} catch (error) {
  say(`\n✗ ${error instanceof Error ? error.message : String(error)}`);
} finally {
  if (flags.has('--keep')) {
    say(
      `\nThe stack is still running. Remove it with:\n  docker ${composeArguments({ envFile }).join(' ')} down --volumes\nand delete ${work}.`,
    );
  } else {
    spawnSync(
      'docker',
      [
        ...composeArguments({ envFile, withPlayers: true }),
        'down',
        '--volumes',
        '--remove-orphans',
      ],
      {
        cwd: ROOT,
        stdio: 'ignore',
      },
    );
    rmSync(work, { recursive: true, force: true });
  }
}

say('\nSummary:');
for (const result of results) {
  say(`  ${result.problems.length === 0 ? '✓' : '✗'} ${result.name}`);
}
if (failed) {
  say('The production-stack check failed.');
  process.exitCode = 1;
} else {
  say('The production-stack check passed.');
}
