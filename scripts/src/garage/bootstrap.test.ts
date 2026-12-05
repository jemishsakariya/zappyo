import { describe, expect, it } from 'vitest';

import { GarageAdminError, type GarageAdminClient } from './admin-client.js';
import { bootstrapGarage } from './bootstrap.js';

interface FakeBucket {
  id: string;
  alias: string;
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
  } = { layoutVersion: 0, roles: [], keys: new Map(), buckets: [] };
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
        case 'GetBucketInfo': {
          const bucket = state.buckets.find((entry) => entry.alias === query.globalAlias);
          return bucket === undefined ? notFound(operation) : Promise.resolve(bucket);
        }
        case 'CreateBucket': {
          const bucket = {
            id: `bucket-${state.buckets.length + 1}`,
            alias: String(input.globalAlias),
            keys: [],
          };
          state.buckets.push(bucket);
          return Promise.resolve(bucket);
        }
        case 'AllowBucketKey': {
          const bucket = state.buckets.find((entry) => entry.id === input.bucketId);
          bucket?.keys.push({
            accessKeyId: String(input.accessKeyId),
            permissions: { read: true, write: true, owner: true },
          });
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
const KEY = { id: 'GK000000000000000000000001', secret: 'a'.repeat(64), name: 'zappyo-local' };

describe('bootstrapGarage', () => {
  it('prepares an empty Garage: role, key, three buckets and permissions', async () => {
    const garage = createFakeGarage();

    const report = await bootstrapGarage({ admin: garage.admin, bucketNames: BUCKETS, key: KEY });

    expect(report).toEqual({
      layoutApplied: true,
      keyCreated: true,
      bucketsCreated: BUCKETS,
      permissionsGranted: BUCKETS,
    });
    expect(garage.state.layoutVersion).toBe(1);
    expect(garage.state.buckets.map((bucket) => bucket.alias)).toEqual(BUCKETS);
  });

  it('changes nothing when run a second time', async () => {
    const garage = createFakeGarage();
    await bootstrapGarage({ admin: garage.admin, bucketNames: BUCKETS, key: KEY });
    garage.calls.length = 0;

    const report = await bootstrapGarage({ admin: garage.admin, bucketNames: BUCKETS, key: KEY });

    expect(report).toEqual({
      layoutApplied: false,
      keyCreated: false,
      bucketsCreated: [],
      permissionsGranted: [],
    });
    const writes = [
      'UpdateClusterLayout',
      'ApplyClusterLayout',
      'ImportKey',
      'CreateBucket',
      'AllowBucketKey',
    ];
    expect(garage.calls.filter((call) => writes.includes(call))).toEqual([]);
  });

  it('refuses to continue when the existing key has a different secret', async () => {
    const garage = createFakeGarage();
    await bootstrapGarage({ admin: garage.admin, bucketNames: BUCKETS, key: KEY });

    await expect(
      bootstrapGarage({
        admin: garage.admin,
        bucketNames: BUCKETS,
        key: { ...KEY, secret: 'b'.repeat(64) },
      }),
    ).rejects.toThrow(/different secret/);
  });

  it('passes on errors that are not "not found"', async () => {
    const admin: GarageAdminClient = {
      call: () =>
        Promise.reject(new GarageAdminError('GetClusterLayout', 403, 'Forbidden', 'bad token')),
    };

    await expect(bootstrapGarage({ admin, bucketNames: BUCKETS, key: KEY })).rejects.toThrow(
      /403 Forbidden/,
    );
  });
});
