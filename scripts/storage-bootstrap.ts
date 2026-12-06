/**
 * Prepare local or CI Garage storage: storage role, buckets, access key, permissions, website access for
 * the buckets the local proxy serves, and the quarantine bucket's CORS rule for browser uploads.
 * Usage: pnpm storage:bootstrap   (safe to run again; it only does what is missing)
 */
import { createStorage, parseStorageConfig } from '@zappyo/storage';

import { createGarageAdminClient } from './src/garage/admin-client.js';
import { bootstrapGarage, waitForGarage } from './src/garage/bootstrap.js';
import { originsFromList, quarantineCorsRules } from './src/garage/upload-cors.js';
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
  key: {
    id: env.STORAGE_ACCESS_KEY_ID,
    secret: env.STORAGE_SECRET_ACCESS_KEY,
    name: 'zappyo-local',
  },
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

const changes = [
  report.layoutApplied ? 'assigned the storage role' : null,
  report.keyCreated ? `created key ${env.STORAGE_ACCESS_KEY_ID}` : null,
  report.bucketsCreated.length > 0 ? `created buckets ${report.bucketsCreated.join(', ')}` : null,
  report.permissionsGranted.length > 0
    ? `allowed the key on ${report.permissionsGranted.join(', ')}`
    : null,
  report.websiteAccessEnabled.length > 0
    ? `turned on website access for ${report.websiteAccessEnabled.join(', ')}`
    : null,
].filter((change) => change !== null);

process.stdout.write(
  changes.length > 0
    ? `Garage ready: ${changes.join('; ')}.\n`
    : 'Garage ready: everything was already in place.\n',
);
