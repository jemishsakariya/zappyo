/**
 * Prepare a fresh Garage server for Zappyo: give the node a storage role, create the three buckets and
 * the access keys, let each key use the buckets (kyp/backend/storage.md, section 2), and turn on website
 * access for the buckets the proxy serves (games and media, decision 0021). Local development and CI use
 * one key that may also configure the buckets; production has one key per app (BE-0036).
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

const NewKeySchema = z.object({ accessKeyId: z.string(), secretAccessKey: z.string() });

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

/** An access key the setup imports, and whether it may also configure the buckets (CORS, website). */
export interface GarageKeyGrant {
  id: string;
  secret: string;
  name: string;
  /** Owner rights. Local development only: in production no app key may change a bucket's settings. */
  isOwner: boolean;
  /**
   * The only buckets this key may use, each one of `bucketNames`. Not set: every bucket. The backup key
   * reads and restores the games and media buckets and never sees quarantine (decision 0033).
   */
  bucketNames?: readonly string[];
}

export interface GarageBootstrapOptions {
  admin: GarageAdminClient;
  bucketNames: readonly string[];
  /**
   * Buckets Garage's web endpoint may serve to the proxy. Each must also be in `bucketNames`. Never the
   * quarantine bucket: its files are unchecked uploads.
   */
  websiteBucketNames?: readonly string[];
  /**
   * Every key gets read and write on every bucket, or on its own `bucketNames` (Garage's rights are per
   * bucket, BE-0036).
   */
  keys: readonly GarageKeyGrant[];
  capacityBytes?: number;
}

/** What one run changed. An empty report means everything was already in place. */
export interface GarageBootstrapReport {
  layoutApplied: boolean;
  /** Names of the keys imported by this run. */
  keysCreated: string[];
  bucketsCreated: string[];
  /** `<bucket> (<key name>)` for each grant this run made or widened. */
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
async function ensureKey(admin: GarageAdminClient, key: GarageKeyGrant): Promise<boolean> {
  try {
    const existing = KeyInfoSchema.parse(
      await admin.call('GetKeyInfo', { query: { id: key.id, showSecretKey: 'true' } }),
    );
    if (existing.secretAccessKey !== key.secret) {
      throw new Error(
        `Garage already has key ${key.id} (${key.name}) with a different secret. Put the matching ` +
          'secret in the environment, or remove the Garage volumes and start again.',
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

/**
 * Let the key read and write the bucket (and configure it, for an owner key), unless it already may.
 * Garage only adds rights here; a right given by hand earlier is never taken away.
 */
async function ensureKeyCanUseBucket(
  admin: GarageAdminClient,
  bucket: BucketInfo,
  key: Pick<GarageKeyGrant, 'id' | 'isOwner'>,
): Promise<boolean> {
  const grant = bucket.keys.find((entry) => entry.accessKeyId === key.id);
  const permissions = grant?.permissions;
  if (permissions?.read === true && permissions.write && (permissions.owner || !key.isOwner)) {
    return false;
  }
  await admin.call('AllowBucketKey', {
    body: {
      bucketId: bucket.id,
      accessKeyId: key.id,
      permissions: { read: true, write: true, owner: key.isOwner },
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

/** Prepare Garage: storage role, buckets, keys, rights and website access. Returns what it changed. */
export async function bootstrapGarage({
  admin,
  bucketNames,
  websiteBucketNames = [],
  keys,
  capacityBytes = DEFAULT_CAPACITY_BYTES,
}: GarageBootstrapOptions): Promise<GarageBootstrapReport> {
  const unknown = websiteBucketNames.filter((name) => !bucketNames.includes(name));
  if (unknown.length > 0) {
    throw new Error(
      `Website access was asked for buckets that are not created: ${unknown.join(', ')}.`,
    );
  }
  if (keys.length === 0) {
    throw new Error('Garage setup needs at least one access key.');
  }
  for (const key of keys) {
    const outside = (key.bucketNames ?? []).filter((name) => !bucketNames.includes(name));
    if (outside.length > 0) {
      throw new Error(
        `Key ${key.name} was given buckets that are not created: ${outside.join(', ')}.`,
      );
    }
  }
  const report: GarageBootstrapReport = {
    layoutApplied: await ensureLayout(admin, capacityBytes),
    keysCreated: [],
    bucketsCreated: [],
    permissionsGranted: [],
    websiteAccessEnabled: [],
  };
  for (const key of keys) {
    if (await ensureKey(admin, key)) {
      report.keysCreated.push(key.name);
    }
  }
  for (const name of bucketNames) {
    const { bucket, created } = await ensureBucket(admin, name);
    if (created) {
      report.bucketsCreated.push(name);
    }
    for (const key of keys.filter((grant) => grant.bucketNames?.includes(name) ?? true)) {
      if (await ensureKeyCanUseBucket(admin, bucket, key)) {
        report.permissionsGranted.push(`${name} (${key.name})`);
      }
    }
    if (websiteBucketNames.includes(name) && (await ensureWebsiteAccess(admin, bucket))) {
      report.websiteAccessEnabled.push(name);
    }
  }
  return report;
}

/** One line that says what a run changed, for the setup's output. */
export function describeGarageReport(report: GarageBootstrapReport): string {
  const changes = [
    report.layoutApplied ? 'assigned the storage role' : null,
    report.keysCreated.length > 0 ? `imported keys ${report.keysCreated.join(', ')}` : null,
    report.bucketsCreated.length > 0 ? `created buckets ${report.bucketsCreated.join(', ')}` : null,
    report.permissionsGranted.length > 0 ? `allowed ${report.permissionsGranted.join(', ')}` : null,
    report.websiteAccessEnabled.length > 0
      ? `turned on website access for ${report.websiteAccessEnabled.join(', ')}`
      : null,
  ].filter((change) => change !== null);
  return changes.length > 0
    ? `Garage ready: ${changes.join('; ')}.`
    : 'Garage ready: everything was already in place.';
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

/**
 * Run `work` with a short-lived key that owns one bucket, then delete the key, even when `work` fails.
 * Production uses it to write the quarantine bucket's CORS rule, so no app key needs owner rights.
 */
export async function withTemporaryOwnerKey<T>(
  admin: GarageAdminClient,
  bucketName: string,
  work: (key: { id: string; secret: string }) => Promise<T>,
): Promise<T> {
  const bucket = BucketInfoSchema.parse(
    await admin.call('GetBucketInfo', { query: { globalAlias: bucketName } }),
  );
  const created = NewKeySchema.parse(
    await admin.call('CreateKey', { body: { name: `zappyo-setup-${Date.now().toString(36)}` } }),
  );
  try {
    await admin.call('AllowBucketKey', {
      body: {
        bucketId: bucket.id,
        accessKeyId: created.accessKeyId,
        permissions: { read: false, write: false, owner: true },
      },
    });
    return await work({ id: created.accessKeyId, secret: created.secretAccessKey });
  } finally {
    await admin.call('DeleteKey', { query: { id: created.accessKeyId }, body: {} });
  }
}
