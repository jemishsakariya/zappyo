/**
 * Prepare a fresh Garage server for Zappyo: give the node a storage role, create the three buckets and
 * the access key, let the key use the buckets (kyp/backend/storage.md, section 2), and turn on website
 * access for the buckets the local proxy serves (games and media, decision 0021).
 *
 * Safe to run any number of times: each step first checks whether its work is already done.
 */
import { z } from 'zod';

import { GarageAdminError, type GarageAdminClient } from './admin-client.js';

const ClusterStatusSchema = z.object({
  nodes: z.array(z.object({ id: z.string(), isUp: z.boolean() })),
});

const ClusterLayoutSchema = z.object({
  version: z.number(),
  roles: z.array(z.object({ id: z.string() })),
});

const KeyInfoSchema = z.object({
  accessKeyId: z.string(),
  secretAccessKey: z.string().nullish(),
});

const BucketInfoSchema = z.object({
  id: z.string(),
  websiteAccess: z.boolean().default(false),
  keys: z.array(
    z.object({
      accessKeyId: z.string(),
      permissions: z.object({ read: z.boolean(), write: z.boolean(), owner: z.boolean() }),
    }),
  ),
});

type BucketInfo = z.infer<typeof BucketInfoSchema>;

/** Storage the single local node offers. Garage only uses it to balance data between nodes. */
const DEFAULT_CAPACITY_BYTES = 10 * 1024 ** 3;

export interface GarageBootstrapOptions {
  admin: GarageAdminClient;
  bucketNames: readonly string[];
  /**
   * Buckets Garage's web endpoint may serve to the proxy. Each must also be in `bucketNames`. Never the
   * quarantine bucket: its files are unchecked uploads.
   */
  websiteBucketNames?: readonly string[];
  key: { id: string; secret: string; name: string };
  capacityBytes?: number;
}

/** What one run changed. An empty report means everything was already in place. */
export interface GarageBootstrapReport {
  layoutApplied: boolean;
  keyCreated: boolean;
  bucketsCreated: string[];
  permissionsGranted: string[];
  websiteAccessEnabled: string[];
}

function isNotFound(error: unknown): boolean {
  return error instanceof GarageAdminError && error.status === 404;
}

/** Give the first node a role. Garage refuses all reads and writes until a layout exists. */
async function ensureLayout(admin: GarageAdminClient, capacityBytes: number): Promise<boolean> {
  const layout = ClusterLayoutSchema.parse(await admin.call('GetClusterLayout'));
  if (layout.roles.length > 0) {
    return false;
  }
  const status = ClusterStatusSchema.parse(await admin.call('GetClusterStatus'));
  const node = status.nodes[0];
  if (node === undefined) {
    throw new Error('Garage reported no nodes, so no storage role can be assigned.');
  }
  await admin.call('UpdateClusterLayout', {
    body: { roles: [{ id: node.id, zone: 'local', capacity: capacityBytes, tags: [] }] },
  });
  await admin.call('ApplyClusterLayout', { body: { version: layout.version + 1 } });
  return true;
}

/** Import the access key from the environment, or check that the existing one matches it. */
async function ensureKey(
  admin: GarageAdminClient,
  key: GarageBootstrapOptions['key'],
): Promise<boolean> {
  try {
    const existing = KeyInfoSchema.parse(
      await admin.call('GetKeyInfo', { query: { id: key.id, showSecretKey: 'true' } }),
    );
    if (existing.secretAccessKey !== key.secret) {
      throw new Error(
        `Garage already has key ${key.id} with a different secret. Put the matching ` +
          'STORAGE_SECRET_ACCESS_KEY in .env, or remove the Garage volumes and start again.',
      );
    }
    return false;
  } catch (error) {
    if (!isNotFound(error)) {
      throw error;
    }
  }
  await admin.call('ImportKey', {
    body: { accessKeyId: key.id, secretAccessKey: key.secret, name: key.name },
  });
  return true;
}

/** Find a bucket by name, creating it when it does not exist yet. */
async function ensureBucket(
  admin: GarageAdminClient,
  name: string,
): Promise<{ bucket: BucketInfo; created: boolean }> {
  try {
    const bucket = BucketInfoSchema.parse(
      await admin.call('GetBucketInfo', { query: { globalAlias: name } }),
    );
    return { bucket, created: false };
  } catch (error) {
    if (!isNotFound(error)) {
      throw error;
    }
  }
  const bucket = BucketInfoSchema.parse(
    await admin.call('CreateBucket', { body: { globalAlias: name } }),
  );
  return { bucket, created: true };
}

/** Let the key read, write and configure the bucket, unless it already may. */
async function ensureKeyCanUseBucket(
  admin: GarageAdminClient,
  bucket: BucketInfo,
  keyId: string,
): Promise<boolean> {
  const grant = bucket.keys.find((entry) => entry.accessKeyId === keyId);
  const permissions = grant?.permissions;
  if (permissions?.read === true && permissions.write && permissions.owner) {
    return false;
  }
  await admin.call('AllowBucketKey', {
    body: {
      bucketId: bucket.id,
      accessKeyId: keyId,
      permissions: { read: true, write: true, owner: true },
    },
  });
  return true;
}

/** Let Garage's web endpoint serve the bucket (no index or error document: the proxy decides). */
async function ensureWebsiteAccess(admin: GarageAdminClient, bucket: BucketInfo): Promise<boolean> {
  if (bucket.websiteAccess) {
    return false;
  }
  await admin.call('UpdateBucket', {
    query: { id: bucket.id },
    body: { websiteAccess: { enabled: true, indexDocument: 'index.html', errorDocument: null } },
  });
  return true;
}

export async function bootstrapGarage({
  admin,
  bucketNames,
  websiteBucketNames = [],
  key,
  capacityBytes = DEFAULT_CAPACITY_BYTES,
}: GarageBootstrapOptions): Promise<GarageBootstrapReport> {
  const unknown = websiteBucketNames.filter((name) => !bucketNames.includes(name));
  if (unknown.length > 0) {
    throw new Error(
      `Website access was asked for buckets that are not created: ${unknown.join(', ')}.`,
    );
  }
  const report: GarageBootstrapReport = {
    layoutApplied: await ensureLayout(admin, capacityBytes),
    keyCreated: await ensureKey(admin, key),
    bucketsCreated: [],
    permissionsGranted: [],
    websiteAccessEnabled: [],
  };
  for (const name of bucketNames) {
    const { bucket, created } = await ensureBucket(admin, name);
    if (created) {
      report.bucketsCreated.push(name);
    }
    if (await ensureKeyCanUseBucket(admin, bucket, key.id)) {
      report.permissionsGranted.push(name);
    }
    if (websiteBucketNames.includes(name) && (await ensureWebsiteAccess(admin, bucket))) {
      report.websiteAccessEnabled.push(name);
    }
  }
  return report;
}

/** Wait until the Garage admin API answers, for example right after `docker compose up`. */
export async function waitForGarage(
  admin: GarageAdminClient,
  { timeoutMs = 60_000, intervalMs = 1_000 }: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      ClusterStatusSchema.parse(await admin.call('GetClusterStatus'));
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }
  const reason = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`Garage did not answer within ${timeoutMs / 1000} seconds: ${reason}`);
}
