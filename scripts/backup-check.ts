/**
 * The backup and restore check (P8-PL-07, kyp/decisions/0033-backups-from-one-container.md):
 * the whole path of kyp/runbooks.md ("Restore a backup") on this machine, with a stand-in for the
 * off-server store (scripts/src/backup-check/plan.ts says what differs from a server).
 *
 *  1. Start docker-compose.prod.yml with production settings, put a published game, a media file and
 *     audit entries in it, and take its fingerprint.
 *  2. Run the daily backup as the server's timer does; the worker must read a fresh marker. A backup that
 *     cannot reach the store must fail and leave the marker alone. The pre-deploy dump goes to its folder.
 *  3. Remove the stack with its volumes: the server is lost.
 *  4. Restore into a new Compose project: the database from the newest dump (with the age private key),
 *     the migrate step, the buckets, then the whole stack. Each step is timed.
 *  5. Check the restore: the same fingerprint, a game that plays from the restored files with every header,
 *     no storage header shown to players, the media file, and the audit log still append-only.
 *
 * Everything is removed at the end, pass or fail; `--keep` leaves the restored stack and the stand-in.
 *
 * Usage: pnpm backup:check [--skip-build | --reuse-check-images] [--keep]
 *   --skip-build          the six images are already tagged zappyo-backup-check/<image>:local
 *   --reuse-check-images  use the five images `pnpm prod:check` built (zappyo-check/<image>:local) and
 *                         build only the backup image
 * Needs: Docker with Compose, openssl, and the workspace built (`pnpm build`).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { bootstrapGarage, createGarageAdminClient, waitForGarage } from '@zappyo/migrate';

import {
  BACKUP_CHECK_PROJECT,
  backupCheckComposeArguments,
  backupCheckData,
  backupCheckEnvironment,
  backupCheckImageTag,
  fingerprintProblems,
  fingerprintSql,
  leakedStorageHeaders,
  MARKER_PATH,
  OFFSITE,
  publicKeyOf,
  RESTORE_CHECK_PROJECT,
  seedSql,
} from './src/backup-check/plan.js';
import { buildImage } from './src/docker/build-image.js';
import { pinnedImageOf } from './src/docker/pinned-images.js';
import { readProdCheckEnv } from './src/lib/env.js';
import {
  CHECK_DOMAIN,
  checkEnvironment,
  envFileText,
  hostsOf,
  imageTagOf,
  randomHex,
  RELEASE_IMAGES,
} from './src/prod-check/plan.js';
import { WRITE_OBJECTS_SCRIPT } from './src/prod-check/seed.js';
import { makeCheckCertificates } from './src/prod-check/tls.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const HOSTS = hostsOf(CHECK_DOMAIN);
/** The stand-in off-server store runs the stack's own Garage image. */
const GARAGE_IMAGE = pinnedImageOf('dxflrs/garage');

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

/** Like `run`, but returns the exit code and both outputs instead of throwing. */
function attempt(command: string, args: readonly string[]): { status: number; output: string } {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return { status: result.status ?? -1, output: `${result.stdout}${result.stderr}`.trim() };
}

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

const seconds = (since: number): string => `${((Date.now() - since) / 1000).toFixed(1)} s`;

const flags = new Set(process.argv.slice(2));
const { processEnvironment, extraCaFile, nodeExtraCaCerts } = readProdCheckEnv();
const work = mkdtempSync(path.join(tmpdir(), 'zappyo-backup-check-'));
const caDirectory = path.join(work, 'ca');
const tlsDirectory = path.join(work, 'tls');
mkdirSync(caDirectory);
mkdirSync(tlsDirectory);
const envFile = path.join(work, 'check.env');
const identityFile = path.join(work, 'backup-age-identity.txt');
const caBundle = path.join(caDirectory, 'bundle.pem');

const results: Array<{ name: string; problems: string[] }> = [];
const timings: Array<[string, string]> = [];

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

const composeOf =
  (project: string) =>
  (args: readonly string[], input?: string): string =>
    run('docker', [...backupCheckComposeArguments({ project, envFile }), ...args], input);
const source = composeOf(BACKUP_CHECK_PROJECT);
const restored = composeOf(RESTORE_CHECK_PROJECT);

function startStack(compose: (args: readonly string[]) => string): void {
  try {
    compose(['up', '--detach', '--wait', '--wait-timeout', '900']);
  } catch (error) {
    say(compose(['ps', '--all']));
    say(compose(['logs', '--tail', '40']));
    throw error;
  }
}

function sqlIn(
  compose: (args: readonly string[], input?: string) => string,
  statement: string,
): string {
  return compose(
    [
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      'zappyo',
      '-d',
      'zappyo',
      '--no-psqlrc',
      '--quiet',
      '--tuples-only',
      '--no-align',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    statement,
  );
}

/** One HTTPS request to the proxy's published port, for a host of the check's domain. */
function viaProxy(
  httpsPort: number,
  host: string,
  requestPath: string,
): Promise<{ status: number; headers: Record<string, unknown>; body: string }> {
  return new Promise((resolve, reject) => {
    const outgoing = httpsRequest(
      {
        host: '127.0.0.1',
        port: httpsPort,
        path: requestPath,
        servername: host,
        headers: { host },
        ca: readFileSync(caBundle),
        agent: false,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            headers: { ...response.headers },
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
      },
    );
    outgoing.setTimeout(15_000, () =>
      outgoing.destroy(new Error(`${host}${requestPath}: timed out`)),
    );
    outgoing.on('error', reject);
    outgoing.end();
  });
}

/** Seconds since the marker changed, read from inside the worker through its read-only mount. */
function markerAgeSeconds(): number {
  const output = source([
    'exec',
    '-T',
    'worker',
    'node',
    '-e',
    `const fs = require('node:fs'); process.stdout.write(String((Date.now() - fs.statSync(${JSON.stringify(MARKER_PATH)}).mtimeMs) / 1000))`,
  ]);
  return Number(output);
}

function markerModifiedAt(): string {
  return source([
    'run',
    '--rm',
    '--no-deps',
    '--entrypoint',
    'stat',
    'backup',
    '-c',
    '%Y',
    MARKER_PATH,
  ]);
}

function prepareImages(): void {
  if (flags.has('--skip-build')) {
    return;
  }
  if (flags.has('--reuse-check-images')) {
    for (const image of RELEASE_IMAGES) {
      run('docker', ['tag', imageTagOf(image), backupCheckImageTag(image)]);
    }
  } else {
    for (const image of RELEASE_IMAGES) {
      say(`Building ${backupCheckImageTag(image)}…`);
      buildImage({ root: ROOT, image, tag: backupCheckImageTag(image), extraCaFile });
    }
  }
  say(`Building ${backupCheckImageTag('backup')}…`);
  buildImage({ root: ROOT, image: 'backup', tag: backupCheckImageTag('backup'), extraCaFile });
}

function publishedPort(container: string, port: number): number {
  const mapping = run('docker', ['port', container, `${String(port)}/tcp`]).split('\n')[0] ?? '';
  return Number(mapping.slice(mapping.lastIndexOf(':') + 1));
}

/** The stand-in for the off-server store: a Garage on its own network, with one bucket and one key. */
async function startOffsiteStore(): Promise<{ id: string; secret: string }> {
  removeOffsiteStore();
  run('docker', ['network', 'create', OFFSITE.network]);
  const adminToken = randomHex(32);
  run('docker', [
    'run',
    '--detach',
    '--name',
    OFFSITE.container,
    '--network',
    OFFSITE.network,
    '--publish',
    '127.0.0.1::3903',
    '--env',
    `GARAGE_RPC_SECRET=${randomHex(32)}`,
    '--env',
    `GARAGE_ADMIN_TOKEN=${adminToken}`,
    '--volume',
    `${path.join(ROOT, 'infrastructure/garage/garage.toml')}:/etc/garage.toml:ro`,
    GARAGE_IMAGE,
  ]);
  const admin = createGarageAdminClient({
    baseUrl: `http://127.0.0.1:${String(publishedPort(OFFSITE.container, 3903))}`,
    token: adminToken,
  });
  await waitForGarage(admin);
  const key = { id: `GK${randomHex(12)}`, secret: randomHex(32) };
  await bootstrapGarage({
    admin,
    bucketNames: [OFFSITE.bucket],
    keys: [{ ...key, name: 'offsite', isOwner: false }],
  });
  return key;
}

function removeOffsiteStore(): void {
  spawnSync('docker', ['rm', '--force', '--volumes', OFFSITE.container], { stdio: 'ignore' });
  spawnSync('docker', ['network', 'rm', OFFSITE.network], { stdio: 'ignore' });
}

function removeStack(project: string): void {
  spawnSync(
    'docker',
    [
      ...backupCheckComposeArguments({ project, envFile }),
      '--profile',
      'backup',
      'down',
      '--volumes',
      '--remove-orphans',
    ],
    { cwd: ROOT, stdio: 'ignore' },
  );
}

let failed = true;
try {
  const caFile = makeCheckCertificates({ caDirectory, tlsDirectory, domain: CHECK_DOMAIN });
  const trusted = nodeExtraCaCerts === null ? '' : `${readFileSync(nodeExtraCaCerts, 'utf8')}\n`;
  writeFileSync(caBundle, `${trusted}${readFileSync(caFile, 'utf8')}`);
  const [httpPort = 0, httpsPort = 0] = await freePorts(2);

  prepareImages();

  // The owner's key pair: the public key goes to the server, the private key stays with the owner.
  const keyPair = run('docker', [
    'run',
    '--rm',
    '--entrypoint',
    'age-keygen',
    backupCheckImageTag('backup'),
  ]);
  // Readable by all, inside the check's own folder (mode 0700, mkdtemp): the backup container runs with no
  // capabilities, so its root cannot read a 0600 file owned by another user (CI's runner is uid 1001).
  // A throwaway test key; on a server the owner's key file is root's and mounted for root.
  writeFileSync(identityFile, `${keyPair}\n`, { mode: 0o644 });
  const offsiteKey = await startOffsiteStore();
  writeFileSync(
    envFile,
    envFileText(
      backupCheckEnvironment({
        base: checkEnvironment({ httpPort, httpsPort, tlsDirectory }),
        ageRecipient: publicKeyOf(keyPair),
        offsiteKey,
      }),
    ),
    { mode: 0o600 },
  );

  say(`Starting the stack to back up as project ${BACKUP_CHECK_PROJECT}…`);
  removeStack(BACKUP_CHECK_PROJECT);
  removeStack(RESTORE_CHECK_PROJECT);
  startStack(source);

  const data = backupCheckData();
  say(
    source(
      ['exec', '-T', 'worker', 'node', '--input-type=module', '-e', WRITE_OBJECTS_SCRIPT],
      JSON.stringify(data.files),
    ),
  );
  sqlIn(source, seedSql(data));
  const cutoff = sqlIn(source, 'SELECT to_char(now(), \'YYYY-MM-DD"T"HH24:MI:SS.USOF\')');
  const before = sqlIn(source, fingerprintSql(cutoff));
  say(`Fingerprint: ${before}`);

  await check('The daily backup runs and the worker reads its marker', () => {
    const started = Date.now();
    say(source(['run', '--rm', '--no-TTY', 'backup']).replaceAll(/^/gm, '  '));
    timings.push(['daily backup', seconds(started)]);
    const age = markerAgeSeconds();
    return age >= 0 && age < 300 ? [] : [`the worker sees a marker ${String(age)} seconds old`];
  });

  await check('A backup that cannot reach the store fails and keeps the marker', () => {
    const marker = markerModifiedAt();
    const result = attempt('docker', [
      ...backupCheckComposeArguments({ project: BACKUP_CHECK_PROJECT, envFile }),
      'run',
      '--rm',
      '--no-TTY',
      '--env',
      'BACKUP_S3_SECRET_ACCESS_KEY=not-the-secret',
      'backup',
    ]);
    return [
      ...(result.status === 0 ? ['the backup succeeded with a wrong secret'] : []),
      ...(markerModifiedAt() === marker ? [] : ['the failed backup changed the marker']),
    ];
  });

  await check('The pre-deploy dump goes to its own folder', () => {
    source(['run', '--rm', '--no-TTY', 'backup', 'database']);
    const listing = source(['run', '--rm', '--no-TTY', 'backup', 'list']);
    say(listing.replaceAll(/^/gm, '  '));
    return [
      ...(/^before-deploy\/zappyo-\d{8}T\d{6}Z\.dump\.age$/m.test(listing)
        ? []
        : ['no dump in before-deploy/']),
      ...(/^daily\/zappyo-\d{8}T\d{6}Z\.dump\.age$/m.test(listing) ? [] : ['no dump in daily/']),
    ];
  });

  say(`\nRemoving ${BACKUP_CHECK_PROJECT} with its volumes: the server is lost.`);
  removeStack(BACKUP_CHECK_PROJECT);

  say(`Restoring into project ${RESTORE_CHECK_PROJECT}…`);
  const restoreStarted = Date.now();
  restored(['up', '--detach', '--wait', 'postgres', 'garage']);
  let step = Date.now();
  restored([
    'run',
    '--rm',
    '--no-TTY',
    '--user',
    'root',
    '--volume',
    `${identityFile}:/run/secrets/backup-age-identity:ro`,
    'backup',
    'restore-database',
  ]);
  timings.push(['restore the database', seconds(step)]);
  const after = sqlIn(restored, fingerprintSql(cutoff));
  step = Date.now();
  restored(['run', '--rm', '--no-TTY', 'migrate']);
  timings.push(['migrate step', seconds(step)]);
  step = Date.now();
  restored(['run', '--rm', '--no-TTY', 'backup', 'restore-storage']);
  timings.push(['restore the buckets', seconds(step)]);
  step = Date.now();
  startStack(restored);
  timings.push(['start the stack', seconds(step)]);
  timings.push(['whole restore', seconds(restoreStarted)]);

  await check('The database comes back as it was', () => fingerprintProblems(before, after));

  const gameHost = `${data.game.gameKey}.${HOSTS.gameDomain}`;
  const buildPath = `/${data.game.buildId}`;
  await check('The published game plays from the restored files', async () => {
    const page = await viaProxy(httpsPort, gameHost, `${buildPath}/index.html`);
    return [
      ...(page.status === 200 ? [] : [`index.html: ${String(page.status)}`]),
      ...(page.body.includes(data.game.pageText) ? [] : ['index.html is not the stored page']),
    ];
  });

  await check('Restored game files keep their headers through the proxy', () => {
    const result = spawnSync(
      'pnpm',
      [
        '--filter',
        '@zappyo/proxy',
        'exec',
        'vitest',
        'run',
        '--config',
        'vitest.integration.config.ts',
        'test/game-headers.integration.test.ts',
      ],
      {
        cwd: ROOT,
        stdio: 'inherit',
        env: {
          ...processEnvironment,
          NODE_EXTRA_CA_CERTS: caBundle,
          GAME_HEADERS_TEST_BASE_URL: `https://${gameHost}${buildPath}/`,
          GAME_HEADERS_TEST_CONNECT_TO: `127.0.0.1:${String(httpsPort)}`,
        },
      },
    );
    return result.status === 0 ? [] : ['game-headers.integration.test.ts failed'];
  });

  await check('Restored files show players no storage headers, and media is served', async () => {
    const gameFile = await viaProxy(httpsPort, gameHost, `${buildPath}/js/sample.js`);
    const media = await viaProxy(httpsPort, HOSTS.assets, `/${data.mediaKey}`);
    return [
      ...(gameFile.status === 200 ? [] : [`js/sample.js: ${String(gameFile.status)}`]),
      ...(media.status === 200 ? [] : [`${data.mediaKey}: ${String(media.status)}`]),
      ...leakedStorageHeaders(gameFile.headers).map((name) => `a game file shows ${name}`),
      ...leakedStorageHeaders(media.headers).map((name) => `a media file shows ${name}`),
    ];
  });

  await check('The audit log is complete and still append-only', () => {
    const seeded = sqlIn(
      restored,
      "SELECT count(*) FROM audit_logs WHERE action = 'backup-check.seed'",
    );
    const change = attempt('docker', [
      ...backupCheckComposeArguments({ project: RESTORE_CHECK_PROJECT, envFile }),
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
      "UPDATE audit_logs SET summary = 'changed' WHERE action = 'backup-check.seed'",
    ]);
    return [
      ...(seeded === String(data.auditSummaries.length)
        ? []
        : [`${seeded} of the ${String(data.auditSummaries.length)} audit entries came back`]),
      ...(change.status === 0 ? ['an audit entry could be changed after the restore'] : []),
    ];
  });

  failed = results.some((result) => result.problems.length > 0);
} catch (error) {
  say(`\n✗ ${error instanceof Error ? error.message : String(error)}`);
} finally {
  if (flags.has('--keep')) {
    say(
      `\nThe restored stack and the stand-in are still running. Remove them with:\n` +
        `  docker ${backupCheckComposeArguments({ project: RESTORE_CHECK_PROJECT, envFile }).join(' ')} --profile backup down --volumes\n` +
        `  docker rm --force --volumes ${OFFSITE.container} && docker network rm ${OFFSITE.network}\n` +
        `and delete ${work}.`,
    );
  } else {
    removeStack(BACKUP_CHECK_PROJECT);
    removeStack(RESTORE_CHECK_PROJECT);
    removeOffsiteStore();
    rmSync(work, { recursive: true, force: true });
  }
}

say('\nTimes:');
for (const [name, time] of timings) {
  say(`  ${name}: ${time}`);
}
say('\nSummary:');
for (const result of results) {
  say(`  ${result.problems.length === 0 ? '✓' : '✗'} ${result.name}`);
}
if (failed) {
  say('The backup check failed.');
  process.exitCode = 1;
} else {
  say('The backup check passed.');
}
