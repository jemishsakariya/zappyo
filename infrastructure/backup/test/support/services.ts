/**
 * The throwaway services the backup image's tests run against, on their own Docker network: a PostgreSQL 18
 * (the production image) and a Garage that holds both "our" buckets and the stand-in for the off-server
 * store. Nothing here touches the development services or their data; `stopTestServices` removes it all.
 */
import { randomBytes } from 'node:crypto';
import path from 'node:path';

import { bootstrapGarage, createGarageAdminClient, waitForGarage } from '@zappyo/migrate';
import { createStorage, type Storage } from '@zappyo/storage';

import { docker, dockerOutput, REPOSITORY_ROOT } from './docker.js';

const GARAGE_IMAGE = 'dxflrs/garage:v2.6.0';
const POSTGRES_IMAGE = 'postgres:18-alpine';

/** Bucket names: what the apps use, the restore targets, and the off-server stand-in. */
export const TEST_BUCKETS = {
  games: 'zappyo-games',
  media: 'zappyo-media',
  restoredGames: 'restored-games',
  restoredMedia: 'restored-media',
  offsite: 'offsite-backups',
} as const;

export interface TestKey {
  id: string;
  secret: string;
}

export interface TestServices {
  /** A suffix that makes every name of this run unique. */
  runId: string;
  network: string;
  postgres: { container: string; password: string };
  garage: { container: string; s3Port: number };
  /** Our storage (games, media and the restore targets). */
  storageKey: TestKey;
  /** The off-server store's own key: only its bucket. */
  offsiteKey: TestKey;
  stateVolume: string;
  workVolume: string;
}

function randomKey(): TestKey {
  return {
    id: `GK${randomBytes(12).toString('hex')}`,
    secret: randomBytes(32).toString('hex'),
  };
}

function publishedPort(container: string, port: number): number {
  const mapping = dockerOutput(['port', container, `${String(port)}/tcp`]).split('\n')[0] ?? '';
  return Number(mapping.slice(mapping.lastIndexOf(':') + 1));
}

async function waitForPostgres(container: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (docker(['exec', container, 'pg_isready', '-U', 'postgres']).status === 0) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('The test PostgreSQL did not start.');
}

/** Start the network, PostgreSQL and Garage, and prepare the buckets and keys. */
export async function startTestServices(): Promise<TestServices> {
  const runId = randomBytes(4).toString('hex');
  const network = `zappyo-backup-test-${runId}`;
  const services: TestServices = {
    runId,
    network,
    postgres: { container: `${network}-postgres`, password: randomBytes(16).toString('hex') },
    garage: { container: `${network}-garage`, s3Port: 0 },
    storageKey: randomKey(),
    offsiteKey: randomKey(),
    stateVolume: `${network}-state`,
    workVolume: `${network}-work`,
  };
  const adminToken = randomBytes(32).toString('hex');

  dockerOutput(['network', 'create', network]);
  dockerOutput(['volume', 'create', services.stateVolume]);
  dockerOutput(['volume', 'create', services.workVolume]);
  dockerOutput([
    'run',
    '--detach',
    '--name',
    services.postgres.container,
    '--network',
    network,
    '--env',
    `POSTGRES_PASSWORD=${services.postgres.password}`,
    POSTGRES_IMAGE,
  ]);
  dockerOutput([
    'run',
    '--detach',
    '--name',
    services.garage.container,
    '--network',
    network,
    '--publish',
    '127.0.0.1::3900',
    '--publish',
    '127.0.0.1::3903',
    '--env',
    `GARAGE_RPC_SECRET=${randomBytes(32).toString('hex')}`,
    '--env',
    `GARAGE_ADMIN_TOKEN=${adminToken}`,
    '--volume',
    `${path.join(REPOSITORY_ROOT, 'infrastructure/garage/garage.toml')}:/etc/garage.toml:ro`,
    GARAGE_IMAGE,
  ]);
  services.garage.s3Port = publishedPort(services.garage.container, 3900);

  const admin = createGarageAdminClient({
    baseUrl: `http://127.0.0.1:${String(publishedPort(services.garage.container, 3903))}`,
    token: adminToken,
  });
  await waitForGarage(admin);
  await bootstrapGarage({
    admin,
    bucketNames: Object.values(TEST_BUCKETS),
    keys: [
      {
        ...services.storageKey,
        name: 'storage',
        isOwner: false,
        bucketNames: [
          TEST_BUCKETS.games,
          TEST_BUCKETS.media,
          TEST_BUCKETS.restoredGames,
          TEST_BUCKETS.restoredMedia,
        ],
      },
      {
        ...services.offsiteKey,
        name: 'offsite',
        isOwner: false,
        bucketNames: [TEST_BUCKETS.offsite],
      },
    ],
  });
  await waitForPostgres(services.postgres.container);
  return services;
}

/** Remove the containers, volumes and network of the run. */
export function stopTestServices(services: TestServices): void {
  docker(['rm', '--force', '--volumes', services.postgres.container, services.garage.container]);
  docker(['volume', 'rm', '--force', services.stateVolume, services.workVolume]);
  docker(['network', 'rm', services.network]);
}

/**
 * A storage client from the test process to one bucket of the test Garage, through its published port.
 * The bucket is reached under the role `games`; the other roles point at the same bucket and are unused.
 */
export function storageForBucket(services: TestServices, bucket: string, key: TestKey): Storage {
  return createStorage({
    endpoint: `http://127.0.0.1:${String(services.garage.s3Port)}`,
    publicEndpoint: `http://127.0.0.1:${String(services.garage.s3Port)}`,
    region: 'garage',
    accessKeyId: key.id,
    secretAccessKey: key.secret,
    forcePathStyle: true,
    buckets: { quarantine: bucket, games: bucket, media: bucket },
    mediaPublicBaseUrl: 'http://media.invalid',
    gameDomain: 'play.invalid',
    gameDomainProtocol: 'http',
  });
}

/** Run SQL in the test PostgreSQL with psql; returns the unaligned rows. */
export function sql(services: TestServices, database: string, statement: string): string {
  return dockerOutput([
    'exec',
    '--interactive',
    services.postgres.container,
    'psql',
    '--username',
    'postgres',
    '--dbname',
    database,
    '--no-psqlrc',
    '--tuples-only',
    '--no-align',
    '--set',
    'ON_ERROR_STOP=1',
    '--command',
    statement,
  ]);
}
