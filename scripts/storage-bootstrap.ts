/**
 * Prepare local or CI Garage storage: storage role, buckets, access key, permissions, website access for
 * the buckets the local proxy serves, and the quarantine bucket's CORS rule for browser uploads.
 * Usage: pnpm storage:bootstrap   (safe to run again; it only does what is missing)
 * Production prepares its storage from the migrate image instead (infrastructure/migrate, BE-0036).
 */
import {
  bootstrapGarage,
  createGarageAdminClient,
  describeGarageReport,
  originsFromList,
  quarantineCorsRules,
  waitForGarage,
} from '@zappyo/migrate';
import { createStorage, parseStorageConfig } from '@zappyo/storage';

import { readAllEnv, readGarageEnv, readUploadCorsEnv } from './src/lib/env.js';

const env = readGarageEnv();
const admin = createGarageAdminClient({
  baseUrl: env.GARAGE_ADMIN_URL,
  token: env.GARAGE_ADMIN_TOKEN,
});

await waitForGarage(admin);
const report = await bootstrapGarage({
  admin,
  bucketNames: [env.STORAGE_BUCKET_QUARANTINE, env.STORAGE_BUCKET_GAMES, env.STORAGE_BUCKET_MEDIA],
  websiteBucketNames: [env.STORAGE_BUCKET_GAMES, env.STORAGE_BUCKET_MEDIA],
  // One key for all three buckets locally; it may also set the CORS rule below.
  keys: [
    {
      id: env.STORAGE_ACCESS_KEY_ID,
      secret: env.STORAGE_SECRET_ACCESS_KEY,
      name: 'zappyo-local',
      isOwner: true,
    },
  ],
});

// The CORS rule is written every time: it is one small request, and it follows any change of origin.
const origins = readUploadCorsEnv();
const storage = createStorage(parseStorageConfig(readAllEnv()));
try {
  await storage.setBucketCors(
    'quarantine',
    quarantineCorsRules({
      adminOrigin: origins.ADMIN_ORIGIN,
      webOrigin: origins.WEB_ORIGIN,
      testOrigins: originsFromList(origins.STORAGE_UPLOAD_TEST_ORIGINS),
    }),
  );
} finally {
  storage.close();
}

process.stdout.write(`${describeGarageReport(report)}\n`);
