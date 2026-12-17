import { describe, expect, it } from 'vitest';

import { GarageAdminError, type GarageAdminClient } from './admin-client.js';
import { bootstrapGarage, withTemporaryOwnerKey } from './bootstrap.js';

interface FakeBucket {
  id: string;
  alias: string;
  websiteAccess: boolean;
  keys: Array<{
    accessKeyId: string;
    permissions: { read: boolean; write: boolean; owner: boolean };
  }>;
}

function readBody(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null ? Object.fromEntries(Object.entries(body)) : {};
}

/** An in-memory Garage admin API with just the operations the bootstrap uses. */
function createFakeGarage() {
  const state: {
    layoutVersion: number;
    roles: Array<{ id: string }>;
    keys: Map<string, string>;
    buckets: FakeBucket[];
    keysCreated: number;
  } = { layoutVersion: 0, roles: [], keys: new Map(), buckets: [], keysCreated: 0 };
  const calls: string[] = [];

  function notFound(operation: string): never {
    throw new GarageAdminError(operation, 404, 'NotFound', 'not found');
  }

  const admin: GarageAdminClient = {
    call(operation, { query = {}, body } = {}) {
      calls.push(operation);
      const input = readBody(body);
      switch (operation) {
        case 'GetClusterStatus':
          return Promise.resolve({ nodes: [{ id: 'node-1', isUp: true }] });
        case 'GetClusterLayout':
          return Promise.resolve({ version: state.layoutVersion, roles: state.roles });
        case 'UpdateClusterLayout':
          state.roles = [{ id: 'node-1' }];
          return Promise.resolve({});
        case 'ApplyClusterLayout':
          state.layoutVersion = Number(input.version);
          return Promise.resolve({});
        case 'GetKeyInfo': {
          const secret = state.keys.get(query.id ?? '');
          return secret === undefined
            ? notFound(operation)
            : Promise.resolve({ accessKeyId: query.id, secretAccessKey: secret });
        }
        case 'ImportKey':
          state.keys.set(String(input.accessKeyId), String(input.secretAccessKey));
          return Promise.resolve({});
        case 'CreateKey': {
          state.keysCreated += 1;
          const id = `GKtemporary${String(state.keysCreated)}`;
          state.keys.set(id, 'temporary-secret');
          return Promise.resolve({ accessKeyId: id, secretAccessKey: 'temporary-secret' });
        }
        case 'DeleteKey':
          state.keys.delete(query.id ?? '');
          for (const bucket of state.buckets) {
            bucket.keys = bucket.keys.filter((entry) => entry.accessKeyId !== query.id);
          }
          return Promise.resolve(null);
        case 'GetBucketInfo': {
          const bucket = state.buckets.find((entry) => entry.alias === query.globalAlias);
          return bucket === undefined ? notFound(operation) : Promise.resolve(bucket);
        }
        case 'CreateBucket': {
          const bucket = {
            id: `bucket-${state.buckets.length + 1}`,
            alias: String(input.globalAlias),
            websiteAccess: false,
            keys: [],
          };
          state.buckets.push(bucket);
          return Promise.resolve(bucket);
        }
        case 'AllowBucketKey': {
          const bucket = state.buckets.find((entry) => entry.id === input.bucketId);
          const permissions = readBody(input.permissions);
          bucket?.keys.push({
            accessKeyId: String(input.accessKeyId),
            permissions: {
              read: permissions.read === true,
              write: permissions.write === true,
              owner: permissions.owner === true,
            },
          });
          return Promise.resolve(bucket);
        }
        case 'UpdateBucket': {
          const bucket = state.buckets.find((entry) => entry.id === query.id);
          if (bucket !== undefined) {
            bucket.websiteAccess = readBody(input.websiteAccess).enabled === true;
          }
          return Promise.resolve(bucket);
        }
        default:
          throw new Error(`The fake Garage does not know ${operation}`);
      }
    },
  };
  return { admin, state, calls };
}

const BUCKETS = ['zappyo-quarantine', 'zappyo-games', 'zappyo-media'];
const WEBSITE_BUCKETS = ['zappyo-games', 'zappyo-media'];
const KEY = {
  id: 'GK000000000000000000000001',
  secret: 'a'.repeat(64),
  name: 'zappyo-local',
  isOwner: true,
};
const API_KEY = {
  id: 'GK000000000000000000000002',
  secret: 'c'.repeat(64),
  name: 'api',
  isOwner: false,
};
const WORKER_KEY = {
  id: 'GK000000000000000000000003',
  secret: 'd'.repeat(64),
  name: 'worker',
  isOwner: false,
};

describe('bootstrapGarage', () => {
  it('prepares an empty Garage: role, key, three buckets, permissions and website access', async () => {
    const garage = createFakeGarage();

    const report = await bootstrapGarage({
      admin: garage.admin,
      bucketNames: BUCKETS,
      websiteBucketNames: WEBSITE_BUCKETS,
      keys: [KEY],
    });

    expect(report).toEqual({
      layoutApplied: true,
      keysCreated: ['zappyo-local'],
      bucketsCreated: BUCKETS,
      permissionsGranted: BUCKETS.map((bucket) => `${bucket} (zappyo-local)`),
      websiteAccessEnabled: WEBSITE_BUCKETS,
    });
    expect(garage.state.layoutVersion).toBe(1);
    expect(garage.state.buckets.map((bucket) => bucket.alias)).toEqual(BUCKETS);
    // The quarantine bucket holds unchecked uploads: the web endpoint never serves it.
    expect(
      garage.state.buckets.filter((bucket) => bucket.websiteAccess).map((bucket) => bucket.alias),
    ).toEqual(WEBSITE_BUCKETS);
  });

  it('changes nothing when run a second time', async () => {
    const garage = createFakeGarage();
    const options = {
      admin: garage.admin,
      bucketNames: BUCKETS,
      websiteBucketNames: WEBSITE_BUCKETS,
      keys: [KEY],
    };
    await bootstrapGarage(options);
    garage.calls.length = 0;

    const report = await bootstrapGarage(options);

    expect(report).toEqual({
      layoutApplied: false,
      keysCreated: [],
      bucketsCreated: [],
      permissionsGranted: [],
      websiteAccessEnabled: [],
    });
    const writes = [
      'UpdateClusterLayout',
      'ApplyClusterLayout',
      'ImportKey',
      'CreateBucket',
      'AllowBucketKey',
      'UpdateBucket',
    ];
    expect(garage.calls.filter((call) => writes.includes(call))).toEqual([]);
  });

  it('refuses to continue when the existing key has a different secret', async () => {
    const garage = createFakeGarage();
    await bootstrapGarage({ admin: garage.admin, bucketNames: BUCKETS, keys: [KEY] });

    await expect(
      bootstrapGarage({
        admin: garage.admin,
        bucketNames: BUCKETS,
        keys: [{ ...KEY, secret: 'b'.repeat(64) }],
      }),
    ).rejects.toThrow(/different secret/);
  });

  it('refuses website access for a bucket it does not create', async () => {
    const garage = createFakeGarage();

    await expect(
      bootstrapGarage({
        admin: garage.admin,
        bucketNames: BUCKETS,
        websiteBucketNames: ['zappyo-other'],
        keys: [KEY],
      }),
    ).rejects.toThrow(/not created: zappyo-other/);
  });

  it('passes on errors that are not "not found"', async () => {
    const admin: GarageAdminClient = {
      call: () =>
        Promise.reject(new GarageAdminError('GetClusterLayout', 403, 'Forbidden', 'bad token')),
    };

    await expect(bootstrapGarage({ admin, bucketNames: BUCKETS, keys: [KEY] })).rejects.toThrow(
      /403 Forbidden/,
    );
  });

  it('gives each production key read and write on every bucket, and owner rights to none', async () => {
    const garage = createFakeGarage();

    const report = await bootstrapGarage({
      admin: garage.admin,
      bucketNames: BUCKETS,
      keys: [API_KEY, WORKER_KEY],
    });

    expect(report.keysCreated).toEqual(['api', 'worker']);
    expect(report.permissionsGranted).toHaveLength(6);
    for (const bucket of garage.state.buckets) {
      expect(bucket.keys).toEqual([
        { accessKeyId: API_KEY.id, permissions: { read: true, write: true, owner: false } },
        { accessKeyId: WORKER_KEY.id, permissions: { read: true, write: true, owner: false } },
      ]);
    }
  });

  it('gives a key with its own bucket list rights on those buckets only', async () => {
    const garage = createFakeGarage();
    const backupKey = {
      id: 'GK000000000000000000000004',
      secret: 'e'.repeat(64),
      name: 'backup',
      isOwner: false,
      bucketNames: WEBSITE_BUCKETS,
    };

    const report = await bootstrapGarage({
      admin: garage.admin,
      bucketNames: BUCKETS,
      keys: [API_KEY, backupKey],
    });

    expect(report.permissionsGranted).toEqual([
      'zappyo-quarantine (api)',
      'zappyo-games (api)',
      'zappyo-games (backup)',
      'zappyo-media (api)',
      'zappyo-media (backup)',
    ]);
    const quarantine = garage.state.buckets.find((bucket) => bucket.alias === 'zappyo-quarantine');
    expect(quarantine?.keys.map((entry) => entry.accessKeyId)).toEqual([API_KEY.id]);
  });

  it('refuses a key limited to a bucket it does not create', async () => {
    const garage = createFakeGarage();

    await expect(
      bootstrapGarage({
        admin: garage.admin,
        bucketNames: BUCKETS,
        keys: [{ ...WORKER_KEY, bucketNames: ['zappyo-other'] }],
      }),
    ).rejects.toThrow(/worker was given buckets that are not created: zappyo-other/);
    expect(garage.calls).toEqual([]);
  });

  it('refuses to run without a key', async () => {
    const garage = createFakeGarage();

    await expect(
      bootstrapGarage({ admin: garage.admin, bucketNames: BUCKETS, keys: [] }),
    ).rejects.toThrow(/at least one access key/);
  });
});

describe('withTemporaryOwnerKey', () => {
  it('lends a key that owns only the one bucket, then deletes it', async () => {
    const garage = createFakeGarage();
    await bootstrapGarage({ admin: garage.admin, bucketNames: BUCKETS, keys: [API_KEY] });

    const seen = await withTemporaryOwnerKey(garage.admin, 'zappyo-quarantine', (key) => {
      const quarantine = garage.state.buckets.find(
        (bucket) => bucket.alias === 'zappyo-quarantine',
      );
      return Promise.resolve({
        key,
        grant: quarantine?.keys.find((entry) => entry.accessKeyId === key.id),
        otherBuckets: garage.state.buckets
          .filter((bucket) => bucket.alias !== 'zappyo-quarantine')
          .flatMap((bucket) => bucket.keys.filter((entry) => entry.accessKeyId === key.id)),
      });
    });

    expect(seen.grant?.permissions).toEqual({ read: false, write: false, owner: true });
    expect(seen.otherBuckets).toEqual([]);
    expect(garage.state.keys.has(seen.key.id)).toBe(false);
  });

  it('deletes the key when the work fails', async () => {
    const garage = createFakeGarage();
    await bootstrapGarage({ admin: garage.admin, bucketNames: BUCKETS, keys: [API_KEY] });

    await expect(
      withTemporaryOwnerKey(garage.admin, 'zappyo-quarantine', () =>
        Promise.reject(new Error('CORS refused')),
      ),
    ).rejects.toThrow('CORS refused');
    expect([...garage.state.keys.keys()]).toEqual([API_KEY.id]);
  });
});
