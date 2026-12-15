import { tmpdir } from 'node:os';
/**
 * P2-BE-07: `process-image` and `delete-media-files` against a real database and the local Garage. Each
 * test makes its own asset, so the tests do not depend on each other.
 */
import { randomBytes } from 'node:crypto';

import { storageKeys } from '@zappyo/storage';
import { MediaVariantRecordsSchema } from '@zappyo/validation';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import type { JobDefinition } from '#src/common/define-job.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  useTestStorage,
} from '#test/helpers/test-worker.js';

import { deleteMediaFilesJob } from './delete-media-files.job.js';
import { processImageJob } from './process-image.job.js';

const database = useTestDatabase();
const storage = useTestStorage();

async function run(job: JobDefinition, mediaAssetId: string): Promise<void> {
  await job.run(
    {
      id: '1',
      name: job.spec.name,
      data: { payload: { mediaAssetId }, requestId: null },
      attemptsMade: 0,
    },
    {
      logger: captureLogger().logger,
      database: database.client,
      email: captureEmails().transport,
      storage,
      clamav: unusedClamav(),
      tempDir: tmpdir(),
      internalApi: unusedInternalApi(),
      website: null,
      now: () => new Date(),
    },
    new AbortController().signal,
  );
}

/** An asset row as the API leaves it after an upload, with its original stored (unless `body` is null). */
async function createAsset(mimeType: string, body: Buffer | null) {
  const asset = await database.client.mediaAsset.create({
    data: {
      kind: 'IMAGE',
      storagePrefix: '',
      originalFileName: 'upload.png',
      mimeType,
      sizeBytes: BigInt(body?.length ?? 0),
      checksumSha256: '',
    },
  });
  const storagePrefix = storageKeys.mediaPrefix(asset.id, asset.createdAt);
  await database.client.mediaAsset.update({ where: { id: asset.id }, data: { storagePrefix } });
  if (body !== null) {
    const extension = mimeType === 'image/jpeg' ? 'jpg' : (mimeType.split('/')[1] ?? 'bin');
    await storage.putObject('media', `${storagePrefix}original.${extension}`, body, {
      contentType: mimeType,
    });
  }
  return { ...asset, storagePrefix };
}

async function png(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: `#${randomBytes(3).toString('hex')}` },
  })
    .png()
    .toBuffer();
}

describe('process-image', () => {
  it('stores the variants with their content type and makes the asset READY; a second run does nothing', async () => {
    const original = await png(800, 400);
    const asset = await createAsset('image/png', original);

    await run(processImageJob, asset.id);

    const ready = await database.client.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } });
    expect(ready).toMatchObject({ status: 'READY', width: 800, height: 400 });
    expect(ready.checksumSha256).toMatch(/^[0-9a-f]{64}$/);
    const variants = MediaVariantRecordsSchema.parse(ready.variants);
    expect(variants.map((variant) => `${String(variant.width)}.${variant.format}`)).toEqual([
      '320.webp',
      '320.avif',
      '640.webp',
      '640.avif',
    ]);
    for (const variant of variants) {
      const stored = await storage.headObject('media', variant.key);
      expect(stored?.contentType).toBe(`image/${variant.format}`);
      expect(stored?.cacheControl).toBe('public, max-age=31536000, immutable');
      expect(stored?.size).toBe(variant.sizeBytes);
    }

    await run(processImageJob, asset.id);
    const again = await database.client.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } });
    expect(again.updatedAt).toEqual(ready.updatedAt);
  });

  it('fails a file that is not an image although it was declared as one', async () => {
    const asset = await createAsset('image/png', Buffer.from('<?php system($_GET["c"]); ?>'));
    await run(processImageJob, asset.id);
    const failed = await database.client.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } });
    expect(failed.status).toBe('FAILED');
    expect(failed.variants).toEqual([]);
  });

  it('fails an SVG file declared as a PNG', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"/>');
    const asset = await createAsset('image/png', svg);
    await run(processImageJob, asset.id);
    expect(
      (await database.client.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } })).status,
    ).toBe('FAILED');
  });

  it('fails an asset whose original is missing', async () => {
    const asset = await createAsset('image/png', null);
    await run(processImageJob, asset.id);
    expect(
      (await database.client.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } })).status,
    ).toBe('FAILED');
  });
});

describe('delete-media-files', () => {
  it('deletes every file of a deleted asset, then its row', async () => {
    const asset = await createAsset('image/png', await png(400, 200));
    await run(processImageJob, asset.id);
    await database.client.mediaAsset.update({
      where: { id: asset.id },
      data: { deletedAt: new Date() },
    });

    await run(deleteMediaFilesJob, asset.id);

    expect(await database.client.mediaAsset.count({ where: { id: asset.id } })).toBe(0);
    const left: string[] = [];
    for await (const object of storage.listObjects('media', asset.storagePrefix)) {
      left.push(object.key);
    }
    expect(left).toEqual([]);
    // A second run finds nothing to do.
    await run(deleteMediaFilesJob, asset.id);
  });

  it('keeps an asset that is not deleted, or that a game uses', async () => {
    const kept = await createAsset('image/png', await png(64, 64));
    await run(deleteMediaFilesJob, kept.id);
    expect(await database.client.mediaAsset.count({ where: { id: kept.id } })).toBe(1);

    const used = await createAsset('image/png', await png(64, 64));
    const game = await database.client.game.create({
      data: {
        gameKey: `g${randomBytes(6).toString('hex')}`,
        slug: `game-${randomBytes(6).toString('hex')}`,
        title: 'Uses the icon',
        integrationMethod: 'ZIP_UPLOAD',
        media: { create: { mediaAssetId: used.id, role: 'ICON' } },
      },
    });
    await database.client.mediaAsset.update({
      where: { id: used.id },
      data: { deletedAt: new Date() },
    });
    await run(deleteMediaFilesJob, used.id);
    expect(await database.client.mediaAsset.count({ where: { id: used.id } })).toBe(1);
    expect(await storage.headObject('media', `${used.storagePrefix}original.png`)).not.toBeNull();
    expect(game.id).toBeDefined();
  });
});
