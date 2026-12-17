import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BUCKETS, type ListedObject } from '@zappyo/storage';
import { STORAGE_BUCKETS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { utcDayOf } from './measure-storage-usage.job.js';
import { measureBucket, measureFolder } from './storage-usage.js';

describe('the storage buckets', () => {
  it('are the same list in @zappyo/storage and in the contract the admin panel reads', () => {
    expect([...BUCKETS]).toEqual([...STORAGE_BUCKETS]);
  });
});

describe('measureBucket', () => {
  it('adds up the size and count of every object', async () => {
    const objects = [{ size: 10 }, { size: 0 }, { size: 32 }];
    const storage = {
      async *listObjects(): AsyncIterable<ListedObject> {
        for (const [index, object] of objects.entries()) {
          yield await Promise.resolve({ key: `k${String(index)}`, ...object });
        }
      },
    };
    expect(await measureBucket(storage, 'media', new AbortController().signal)).toEqual({
      bucket: 'media',
      bytes: 42,
      objectCount: 3,
    });
  });
});

describe('measureFolder', () => {
  it('counts nothing for a folder that does not exist', async () => {
    const folder = join(tmpdir(), 'zappyo-no-such-folder-1f2e3d');
    expect(await measureFolder(folder, new AbortController().signal)).toEqual({
      bytes: 0,
      fileCount: 0,
    });
  });
});

describe('utcDayOf', () => {
  it('gives the UTC day a time belongs to', () => {
    expect(utcDayOf(new Date('2026-12-17T23:59:59.999Z')).toISOString()).toBe(
      '2026-12-17T00:00:00.000Z',
    );
    expect(utcDayOf(new Date('2026-12-18T00:00:00.000Z')).toISOString()).toBe(
      '2026-12-18T00:00:00.000Z',
    );
  });
});
