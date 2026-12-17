import { describe, expect, it } from 'vitest';

import { keyGrantsOf } from './storage-setup.js';

const BUCKETS = { quarantine: 'zappyo-quarantine', games: 'zappyo-games', media: 'zappyo-media' };

describe('keyGrantsOf', () => {
  it('gives the apps every bucket and the backup key only games and media, owner of none', () => {
    const grants = keyGrantsOf(
      [
        { name: 'api', id: 'GK000000000000000000000002', secret: 'a'.repeat(64) },
        { name: 'worker', id: 'GK000000000000000000000003', secret: 'b'.repeat(64) },
        { name: 'backup', id: 'GK000000000000000000000004', secret: 'c'.repeat(64) },
      ],
      BUCKETS,
    );

    expect(grants).toEqual([
      {
        id: 'GK000000000000000000000002',
        secret: 'a'.repeat(64),
        name: 'zappyo-api',
        isOwner: false,
      },
      {
        id: 'GK000000000000000000000003',
        secret: 'b'.repeat(64),
        name: 'zappyo-worker',
        isOwner: false,
      },
      {
        id: 'GK000000000000000000000004',
        secret: 'c'.repeat(64),
        name: 'zappyo-backup',
        isOwner: false,
        bucketNames: ['zappyo-games', 'zappyo-media'],
      },
    ]);
  });
});
