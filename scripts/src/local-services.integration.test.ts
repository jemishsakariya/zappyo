/**
 * Smoke test for the local services in docker-compose.yml (P1-PL-06): one write and one read on each.
 * Needs `docker compose up -d` and a `.env` copied from `.env.example`.
 */
import { randomUUID } from 'node:crypto';

// This test checks the raw Garage service before any app code exists; apps use packages/storage.
// eslint-disable-next-line no-restricted-imports
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Redis } from 'ioredis';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createGarageAdminClient } from './garage/admin-client.js';
import { bootstrapGarage, waitForGarage } from './garage/bootstrap.js';
import { readServicesEnv } from './lib/env.js';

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
    const key = {
      id: env.STORAGE_ACCESS_KEY_ID,
      secret: env.STORAGE_SECRET_ACCESS_KEY,
      name: 'zappyo-local',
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
      await bootstrapGarage({ admin, bucketNames, key });
    });
    afterAll(async () => {
      await s3.send(
        new DeleteObjectCommand({ Bucket: env.STORAGE_BUCKET_QUARANTINE, Key: objectKey }),
      );
      s3.destroy();
    });

    it('is already fully prepared when the bootstrap runs a second time', async () => {
      const report = await bootstrapGarage({ admin, bucketNames, key });

      expect(report).toEqual({
        layoutApplied: false,
        keyCreated: false,
        bucketsCreated: [],
        permissionsGranted: [],
      });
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
  });
});
