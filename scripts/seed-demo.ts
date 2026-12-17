/**
 * `pnpm db:seed:demo`: the development-only demo catalogue (kyp/backend/database-design.md section 15,
 * P3-PL-03). Needs the local services and the worker running (`pnpm dev`), because the worker draws the
 * pictures' variants. Refuses to run with `NODE_ENV=production`. Safe to run again.
 */
import { createStorage, parseStorageConfig } from '@zappyo/storage';
import {
  JOB_RETENTION,
  PROCESS_IMAGE,
  queuePrefixOf,
  REVALIDATE_WEB_CACHE,
  type JobSpec,
} from '@zappyo/validation';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import pg from 'pg';
import { z } from 'zod';

import { seedDemo } from './src/demo/seed-demo.js';
import { readAllEnv } from './src/lib/env.js';

/** The API's cache groups the demo catalogue changes (apps/api/src/common/cache/cached-reads.ts). */
const API_CACHE_GROUPS = ['homepage', 'categories', 'games:list', 'search:suggest', 'ads'];
/** The website's cache tags the demo catalogue and the ads' test mode change (kyp/backend/caching.md section 6). */
const WEBSITE_TAGS = ['home', 'categories', 'navigation', 'games', 'ads', 'settings', 'blog'];

const ENV_SHORT_NAMES = { development: 'dev', test: 'test', production: 'prod' } as const;

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
});

const raw = readAllEnv();
const env = EnvSchema.parse(raw);
if (env.NODE_ENV === 'production') {
  process.stderr.write('The demo catalogue is for development only: NODE_ENV is production.\n');
  process.exit(1);
}

const write = (line: string): void => {
  process.stdout.write(`${line}\n`);
};
const prefix = queuePrefixOf(env.NODE_ENV);
const connection = { url: env.REDIS_URL };
const queues = new Map<string, Queue>();

async function enqueue<Schema extends z.ZodType>(
  spec: JobSpec<Schema>,
  input: z.infer<Schema>,
): Promise<void> {
  const payload = spec.payload.parse(input);
  const queue = queues.get(spec.queue) ?? new Queue(spec.queue, { connection, prefix });
  queues.set(spec.queue, queue);
  const jobId = spec.jobId?.(payload);
  await queue.add(
    spec.name,
    { payload, requestId: null },
    {
      attempts: spec.attempts,
      backoff: { type: spec.backoff.type, delay: spec.backoff.delayMs },
      ...(jobId === undefined ? {} : { jobId }),
      ...JOB_RETENTION,
    },
  );
}

const database = new pg.Client({ connectionString: env.DATABASE_URL });
const redis = new Redis(env.REDIS_URL);
await database.connect();
try {
  const report = await seedDemo({
    database,
    storage: createStorage(parseStorageConfig(raw)),
    queueImage: (mediaAssetId) => enqueue(PROCESS_IMAGE, { mediaAssetId }),
    async refreshCaches() {
      // What the API's cache invalidator does for these tags (BE-0018).
      await Promise.all(
        API_CACHE_GROUPS.map((group) =>
          redis.incr(`zappyo:${ENV_SHORT_NAMES[env.NODE_ENV]}:cache:version:${group}`),
        ),
      );
      await enqueue(REVALIDATE_WEB_CACHE, { tags: WEBSITE_TAGS });
    },
    imageTimeoutMs: 120_000,
    log: write,
  });
  write(
    `Demo categories made: ${report.categoriesCreated.length === 0 ? 'none' : report.categoriesCreated.join(', ')}.`,
  );
  write(`Demo games published: ${String(report.gamesCreated.length)}.`);
  write(
    `Demo blog post: ${report.blogPostsCreated.length === 0 ? 'there already' : report.blogPostsCreated.join(', ')}.`,
  );
  write(
    `Ad test mode: ${report.adPlacementsEnabled.length === 0 ? 'left as saved' : `on, with ${report.adPlacementsEnabled.join(', ')}`}.`,
  );
} finally {
  await database.end();
  redis.disconnect();
  await Promise.all([...queues.values()].map((queue) => queue.close()));
}
