/**
 * Prepares production storage before the apps start (BE-0036): Garage's storage role, the three buckets,
 * one key per app with read and write on every bucket and owner rights on none, the backup container's key
 * with read and write on the games and media buckets only (decision 0033), website access for the
 * games and media buckets the proxy serves, and the quarantine bucket's CORS rule for browser uploads from
 * the website and the admin panel only. Safe to run on every deploy: each step checks first.
 */
import { createStorage } from '@zappyo/storage';

import type { AppStorageKey, SetupConfig } from './config/config.js';
import { createGarageAdminClient, type FetchFunction } from './garage/admin-client.js';
import {
  bootstrapGarage,
  describeGarageReport,
  waitForGarage,
  withTemporaryOwnerKey,
  type GarageKeyGrant,
} from './garage/bootstrap.js';
import { quarantineCorsRules } from './garage/upload-cors.js';

/**
 * The Garage grant of each key: no owner rights for any; the backup key only on the two buckets it copies
 * (it never reads unchecked uploads in quarantine).
 */
export function keyGrantsOf(
  keys: readonly AppStorageKey[],
  buckets: SetupConfig['storage']['buckets'],
): GarageKeyGrant[] {
  return keys.map((key) => ({
    id: key.id,
    secret: key.secret,
    name: `zappyo-${key.name}`,
    isOwner: false,
    ...(key.name === 'backup' ? { bucketNames: [buckets.games, buckets.media] } : {}),
  }));
}

/** Prepare Garage for the apps. `write` receives one line about what changed. */
export async function setUpStorage(
  config: SetupConfig,
  write: (line: string) => void,
  fetchFunction: FetchFunction = fetch,
): Promise<void> {
  const admin = createGarageAdminClient({
    baseUrl: config.garageAdmin.url,
    token: config.garageAdmin.token,
    fetch: fetchFunction,
  });
  await waitForGarage(admin);
  const { buckets } = config.storage;
  const report = await bootstrapGarage({
    admin,
    bucketNames: [buckets.quarantine, buckets.games, buckets.media],
    websiteBucketNames: [buckets.games, buckets.media],
    keys: keyGrantsOf(config.appKeys, buckets),
  });
  write(describeGarageReport(report));

  // Written every time: one small request, and it follows any change of the two origins.
  await withTemporaryOwnerKey(admin, buckets.quarantine, async (key) => {
    const storage = createStorage({
      ...config.storage,
      accessKeyId: key.id,
      secretAccessKey: key.secret,
    });
    try {
      await storage.setBucketCors('quarantine', quarantineCorsRules(config.uploadOrigins));
    } finally {
      storage.close();
    }
  });
  write(
    `Uploads: the quarantine bucket accepts browser uploads from ${config.uploadOrigins.webOrigin} ` +
      `and ${config.uploadOrigins.adminOrigin} only.`,
  );
}
