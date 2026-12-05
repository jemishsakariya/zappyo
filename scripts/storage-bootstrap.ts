/**
 * Prepare local or CI Garage storage: storage role, buckets, access key and permissions.
 * Usage: pnpm storage:bootstrap   (safe to run again; it only does what is missing)
 */
import { createGarageAdminClient } from './src/garage/admin-client.js';
import { bootstrapGarage, waitForGarage } from './src/garage/bootstrap.js';
import { readGarageEnv } from './src/lib/env.js';

const env = readGarageEnv();
const admin = createGarageAdminClient({
  baseUrl: env.GARAGE_ADMIN_URL,
  token: env.GARAGE_ADMIN_TOKEN,
});

await waitForGarage(admin);
const report = await bootstrapGarage({
  admin,
  bucketNames: [env.STORAGE_BUCKET_QUARANTINE, env.STORAGE_BUCKET_GAMES, env.STORAGE_BUCKET_MEDIA],
  key: {
    id: env.STORAGE_ACCESS_KEY_ID,
    secret: env.STORAGE_SECRET_ACCESS_KEY,
    name: 'zappyo-local',
  },
});

const changes = [
  report.layoutApplied ? 'assigned the storage role' : null,
  report.keyCreated ? `created key ${env.STORAGE_ACCESS_KEY_ID}` : null,
  report.bucketsCreated.length > 0 ? `created buckets ${report.bucketsCreated.join(', ')}` : null,
  report.permissionsGranted.length > 0
    ? `allowed the key on ${report.permissionsGranted.join(', ')}`
    : null,
].filter((change) => change !== null);

process.stdout.write(
  changes.length > 0
    ? `Garage ready: ${changes.join('; ')}.\n`
    : 'Garage ready: everything was already in place.\n',
);
