/**
 * Smoke test for the local services in docker-compose.yml (P1-PL-06, P2-PL-03): one write and one read on
 * each, and ClamAV finds the EICAR test file. Needs `docker compose up -d` and a `.env` copied from
 * `.env.example`.
 */
import { randomUUID } from 'node:crypto';
import { connect } from 'node:net';

// This test checks the raw Garage service before any app code exists; apps use packages/storage.
// eslint-disable-next-line no-restricted-imports
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { eicarTestFile } from '@zappyo/test-fixtures';
import { Redis } from 'ioredis';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  bootstrapGarage,
  createGarageAdminClient,
  GarageAdminError,
  waitForGarage,
  withTemporaryOwnerKey,
} from '@zappyo/migrate';
import { createStorage, parseStorageConfig } from '@zappyo/storage';

import { readAllEnv, readServicesEnv } from './lib/env.js';
import { pingClamav } from './setup/clamav-ping.js';

const env = readServicesEnv();
const runId = randomUUID();

describe('local services', () => {
  describe('PostgreSQL', () => {
    const client = new pg.Client({ connectionString: env.DATABASE_URL });
    beforeAll(() => client.connect());
    afterAll(() => client.end());

    it('writes a row and reads it back', async () => {
      await client.query('CREATE TEMPORARY TABLE smoke_check (id text PRIMARY KEY)');
      await client.query('INSERT INTO smoke_check (id) VALUES ($1)', [runId]);

      const result = await client.query<{ id: string }>('SELECT id FROM smoke_check');

      expect(result.rows).toEqual([{ id: runId }]);
    });
  });

  describe('Redis', () => {
    const redis = new Redis(env.REDIS_URL, { lazyConnect: true });
    const key = `smoke-test:${runId}`;
    beforeAll(() => redis.connect());
    afterAll(async () => {
      await redis.del(key);
      redis.disconnect();
    });

    it('writes a value and reads it back', async () => {
      await redis.set(key, 'hello', 'EX', 60);

      expect(await redis.get(key)).toBe('hello');
    });
  });

  describe('Garage', () => {
    const admin = createGarageAdminClient({
      baseUrl: env.GARAGE_ADMIN_URL,
      token: env.GARAGE_ADMIN_TOKEN,
    });
    const bucketNames = [
      env.STORAGE_BUCKET_QUARANTINE,
      env.STORAGE_BUCKET_GAMES,
      env.STORAGE_BUCKET_MEDIA,
    ];
    const websiteBucketNames = [env.STORAGE_BUCKET_GAMES, env.STORAGE_BUCKET_MEDIA];
    const key = {
      id: env.STORAGE_ACCESS_KEY_ID,
      secret: env.STORAGE_SECRET_ACCESS_KEY,
      name: 'zappyo-local',
      isOwner: true,
    };
    const s3 = new S3Client({
      endpoint: env.STORAGE_ENDPOINT,
      region: env.STORAGE_REGION,
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.STORAGE_ACCESS_KEY_ID,
        secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
      },
    });
    const objectKey = `smoke-tests/${runId}.txt`;

    beforeAll(async () => {
      await waitForGarage(admin);
      await bootstrapGarage({ admin, bucketNames, websiteBucketNames, keys: [key] });
    });
    afterAll(async () => {
      await s3.send(
        new DeleteObjectCommand({ Bucket: env.STORAGE_BUCKET_QUARANTINE, Key: objectKey }),
      );
      s3.destroy();
    });

    it('is already fully prepared when the bootstrap runs a second time', async () => {
      const report = await bootstrapGarage({ admin, bucketNames, websiteBucketNames, keys: [key] });

      expect(report).toEqual({
        layoutApplied: false,
        keysCreated: [],
        bucketsCreated: [],
        permissionsGranted: [],
        websiteAccessEnabled: [],
      });
    });

    it('lets the web endpoint serve games and media, never the quarantine bucket', async () => {
      const websiteAccess = async (bucket: string): Promise<unknown> => {
        const info = await admin.call('GetBucketInfo', { query: { globalAlias: bucket } });
        return typeof info === 'object' && info !== null && 'websiteAccess' in info
          ? info.websiteAccess
          : undefined;
      };
      expect(await websiteAccess(env.STORAGE_BUCKET_QUARANTINE)).toBe(false);
      expect(await websiteAccess(env.STORAGE_BUCKET_GAMES)).toBe(true);
      expect(await websiteAccess(env.STORAGE_BUCKET_MEDIA)).toBe(true);
    });

    it('writes an object and reads it back', async () => {
      await s3.send(
        new PutObjectCommand({
          Bucket: env.STORAGE_BUCKET_QUARANTINE,
          Key: objectKey,
          Body: 'hello',
        }),
      );

      const object = await s3.send(
        new GetObjectCommand({ Bucket: env.STORAGE_BUCKET_QUARANTINE, Key: objectKey }),
      );

      expect(await object.Body?.transformToString()).toBe('hello');
    });

    // The production setup writes the CORS rule this way, so no app key needs owner rights (BE-0036).
    it('lends a temporary owner key that can set the CORS rule, then deletes it', async () => {
      const storageEnv = readAllEnv();
      const current = createStorage(parseStorageConfig(storageEnv));
      const rules = await current.getBucketCors('quarantine');
      current.close();

      const usedKey = await withTemporaryOwnerKey(
        admin,
        env.STORAGE_BUCKET_QUARANTINE,
        async (temporary) => {
          const storage = createStorage({
            ...parseStorageConfig(storageEnv),
            accessKeyId: temporary.id,
            secretAccessKey: temporary.secret,
          });
          try {
            await storage.setBucketCors('quarantine', rules);
            expect(await storage.getBucketCors('quarantine')).toEqual(rules);
          } finally {
            storage.close();
          }
          return temporary.id;
        },
      );

      const lookup = admin.call('GetKeyInfo', { query: { id: usedKey } });
      await expect(lookup).rejects.toBeInstanceOf(GarageAdminError);
    });
  });

  describe('ClamAV', () => {
    /** Sends bytes to clamd with INSTREAM (4-byte length, data, then a zero length) and returns its answer. */
    function scan(data: Buffer): Promise<string> {
      return new Promise((resolve, reject) => {
        const socket = connect({ host: env.CLAMAV_HOST, port: env.CLAMAV_PORT });
        const chunks: Buffer[] = [];
        socket.on('connect', () => {
          const length = Buffer.alloc(4);
          length.writeUInt32BE(data.length);
          socket.end(Buffer.concat([Buffer.from('zINSTREAM\0'), length, data, Buffer.alloc(4)]));
        });
        socket.on('data', (chunk: Buffer) => chunks.push(chunk));
        socket.on('error', reject);
        socket.on('close', () =>
          resolve(Buffer.concat(chunks).toString('utf8').replace(/\0$/, '')),
        );
      });
    }

    it('answers PING', async () => {
      await expect(pingClamav(env.CLAMAV_HOST, env.CLAMAV_PORT)).resolves.toBeUndefined();
    });

    it('finds the EICAR test file and passes a clean file', async () => {
      expect(await scan(eicarTestFile())).toMatch(/^stream: \S+ FOUND$/);
      expect(await scan(Buffer.from('<!doctype html><title>clean</title>'))).toBe('stream: OK');
    });
  });
});
